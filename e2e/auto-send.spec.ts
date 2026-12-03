import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { lastBill, login, savedBillNo, confirmBox } from "./helpers";

// ADR 0018/0019: after Save the next bill starts at once; the laptop prints the bill itself and the
// WhatsApp sender sends the message with the bill link. Runs the real sender in test mode (it writes
// the messages to a folder instead of sending).
config({ path: ".env.local" });
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const mobile = (end = "") => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`.slice(0, 10 - end.length) + end;

function buildAgent() {
  // Root dependencies are enough in test mode (Baileys loads only for real WhatsApp)
  execFileSync("pnpm", ["exec", "esbuild", "agent/src/main.ts", "--bundle", "--splitting", "--platform=node", "--format=esm", "--packages=external",
    "--tsconfig=agent/tsconfig.json", "--outdir=.e2e-agent", "--entry-names=agent", "--out-extension:.js=.mjs", "--log-level=warning"]);
}

function startAgent(key: string, dir: string): ChildProcess {
  const p = spawn(process.execPath, [".e2e-agent/agent.mjs"], {
    env: { ...process.env, VGR_URL: BASE, VGR_AGENT_KEY: key, VGR_AGENT_FAKE_DIR: dir, NO_PROXY: "localhost,127.0.0.1" },
    stdio: "pipe",
  });
  p.stdout?.on("data", (d) => process.stdout.write(`[agent] ${d}`));
  p.stderr?.on("data", (d) => process.stdout.write(`[agent!] ${d}`));
  return p;
}

async function setUp(page: Page, kind: "WhatsApp sender"): Promise<string> {
  const card = page.getByRole("region", { name: kind });
  await card.getByRole("button", { name: "Set up" }).click();
  const key = await card.getByLabel("Agent login key").inputValue();
  expect(key).toMatch(/^vgra_[A-Za-z0-9]{40}$/);
  return key;
}

async function scanAndSave(page: Page, sku: string, phone: string | null) {
  await page.getByLabel("Scan barcode").fill(sku);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
  if (phone) await page.getByLabel("Customer phone").fill(phone);
  else await page.getByLabel("Walk-in").check();
  await page.getByRole("button", { name: /Save bill/ }).first().click();
  return savedBillNo(page);
}

test.describe("automatic print and WhatsApp", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "agents are shop-wide; test once"));

  test("save → next bill at once; it prints here and the link goes on WhatsApp; failures are listed", async ({ page, request }) => {
    test.setTimeout(120_000);
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const out = mkdtempSync(join(tmpdir(), "vgr-agent-"));
    const agents: ChildProcess[] = [];
    try {
      // A clean start: no agents, nothing waiting from other tests
      await pool.query(`update agents set revoked_at = now() where revoked_at is null`);
      await pool.query(`update bill_jobs set status = 'done', done_at = now() where status in ('pending', 'working')`);
      const p = await pool.query<{ id: string }>(`insert into products (name) values ($1) returning id`, [`Auto ${uniq()}`]);
      const { rows: [v] } = await pool.query<{ sku: string }>(
        `insert into product_variants (product_id, sku, barcode, selling_price, stock_qty) select $1, s, s, 1500, 20 from next_sku() s returning sku`,
        [p.rows[0].id]);

      await login(page);
      await page.goto("/settings?tab=sending");
      const waKey = await setUp(page, "WhatsApp sender");
      await expect(page.getByRole("region", { name: "Printing" })).toContainText("--kiosk-printing");

      // Bad keys are refused
      expect((await request.post("/api/agent/jobs/claim", { headers: { authorization: "Bearer vgra_" + "x".repeat(40) }, data: {} })).status()).toBe(401);

      // Waiting to be linked: the QR shows in Settings
      await request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${waKey}` }, data: { state: "needs_qr", qr: "2@test-link-code" } });
      const waCard = page.getByRole("region", { name: "WhatsApp sender" });
      await expect(waCard.getByTestId("whatsapp-agent-status")).toContainText("waiting to be linked", { timeout: 10_000 });
      await expect(waCard.getByRole("img", { name: "WhatsApp link QR code" })).toBeVisible();

      // Start the sender (test mode)
      buildAgent();
      agents.push(startAgent(waKey, out));
      await expect(waCard.getByTestId("whatsapp-agent-status")).toContainText("connected", { timeout: 20_000 });

      // Bill screen: Print (80 mm) and WhatsApp on; Save goes straight to the next bill.
      // Headless Chromium can't show a print window: count the hidden print frames instead.
      await page.goto("/");
      // Print on for bills with a phone too (bills with no phone print by default)
      await page.evaluate(() => localStorage.setItem("vgr-after-save", JSON.stringify({ print: true, whatsapp: true })));
      await page.reload();
      await page.waitForLoadState("networkidle"); // ticks need the page to be interactive
      await page.evaluate(() => {
        const w = window as unknown as { __prints: number };
        w.__prints = 0;
        const append = Node.prototype.appendChild;
        Node.prototype.appendChild = function <T extends Node>(this: Node, n: T): T {
          if (n instanceof HTMLIFrameElement && n.src.startsWith("blob:")) {
            w.__prints++;
            return n;
          }
          return append.call(this, n) as T;
        };
      });
      await expect(page.getByLabel("Send bill on WhatsApp")).toBeChecked();
      const phone = mobile();
      const no1 = await scanAndSave(page, v.sku, phone);
      await expect(page.getByLabel("Scan barcode")).toBeFocused();
      // Printed here, once
      await expect(lastBill(page)).toContainText("printed · WhatsApp on the way", { timeout: 20_000 });
      expect(await page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);

      // The sender sent the message with the link (no PDF attached)
      const sentLog = () => (existsSync(join(out, "whatsapp.log")) ? readFileSync(join(out, "whatsapp.log"), "utf8") : "");
      await expect.poll(sentLog, { timeout: 30_000 }).toContain(no1);
      const sent = sentLog().trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.invoiceNo === no1);
      expect(sent.phone).toBe(phone);
      expect(sent.message).toMatch(/\/b\/[a-f0-9]{64}/);

      // Recorded on the bill; the link in the message works (the sender stored the PDF)
      const billRow = () =>
        pool.query<{ id: string; share_token: string; sent: boolean; pdf: boolean }>(
          `select id, share_token, whatsapp_sent_at is not null as sent, pdf_key is not null as pdf from invoices where invoice_no = $1`, [no1]);
      await expect.poll(async () => (await billRow()).rows[0], { timeout: 15_000 }).toMatchObject({ sent: true, pdf: true });
      const inv = await billRow();
      await expect
        .poll(async () => (await pool.query(`select count(*)::int as n from bill_jobs j join invoices i on i.id = j.invoice_id where i.invoice_no = $1 and j.status = 'done'`, [no1])).rows[0].n)
        .toBe(1);
      const pub = await request.get(`/b/${inv.rows[0].share_token}`, { headers: { cookie: "" } });
      expect(pub.status()).toBe(200);
      await page.goto(`/bills/${inv.rows[0].id}`);
      await expect(page.getByRole("list", { name: "Sending history" })).toContainText("WhatsApp · sent");
      // The PDF the link opens is the bill (stored by the laptop right after Save)
      expect((await pub.body()).toString("latin1")).toContain(no1);

      // A number that is not on WhatsApp fails once (not retried) and is listed in Settings
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await page.getByLabel("Print bill").uncheck();
      const no2 = await scanAndSave(page, v.sku, mobile("0000"));
      await expect(lastBill(page)).toContainText("WhatsApp on the way");
      await expect
        .poll(async () => (await pool.query(`select j.status from bill_jobs j join invoices i on i.id = j.invoice_id where i.invoice_no = $1`, [no2])).rows[0]?.status, { timeout: 30_000 })
        .toBe("failed");
      await page.goto("/settings?tab=sending");
      const failed = page.getByRole("region", { name: "Not sent" });
      await expect(failed).toContainText(`${no2} · WhatsApp · `);
      await expect(failed).toContainText("is not on WhatsApp");

      // Walk-in: nothing to send on WhatsApp, the strip says so
      await page.goto("/");
      await scanAndSave(page, v.sku, null);
      await expect(lastBill(page)).toContainText("no phone, not sent on WhatsApp");

      // Turning the sender off stops its key
      await page.goto("/settings?tab=sending");
      await page.getByRole("region", { name: "WhatsApp sender" }).getByRole("button", { name: "Turn off" }).click();
      await confirmBox(page, "Turn off");
      await expect(page.getByRole("region", { name: "WhatsApp sender" }).getByRole("button", { name: "Set up" })).toBeVisible();
      expect((await request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${waKey}` }, data: { state: "ready" } })).status()).toBe(401);
    } finally {
      for (const a of agents) a.kill("SIGTERM");
      await pool.query(`update agents set revoked_at = now() where revoked_at is null`);
      await pool.end();
    }
  });
});
