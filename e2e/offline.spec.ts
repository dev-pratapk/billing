import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { lastBill, login, savedBillNo } from "./helpers";

// Phase 7 offline billing on the counter laptop (ADR 0007). Network is cut with context.setOffline.
// The service worker only runs in production builds, so "reload with no internet" is not covered here.
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test.describe.configure({ mode: "serial" });

async function scan(page: Page, code: string) {
  await page.getByLabel("Scan barcode").fill(code);
  await page.keyboard.press("Enter");
}

const bar = (page: Page) => page.getByRole("status", { name: "Offline billing status" });

/** Owner turns offline billing on for this browser ("the laptop"). */
async function setUpLaptop(page: Page) {
  await login(page);
  await page.goto("/settings?tab=offline");
  await page.getByLabel("Name for this laptop").fill(`Counter ${uniq()}`);
  await page.getByRole("button", { name: "Use this laptop for offline billing" }).click();
  await expect(page.getByText("This laptop can now bill without internet.")).toBeVisible();
  await expect(bar(page)).toContainText(/Online · offline billing ready \(\d+ numbers\)/);
}

/** Runs code inside the page against the laptop's IndexedDB store. */
async function idb<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(async (body) => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open("vgr-offline");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return new Function("db", `return (async () => { ${body} })()`)(db);
  }, fn) as Promise<T>;
}

test.describe("offline billing", () => {
  let pool: pg.Pool;
  let variantId: string;
  let sku: string;
  const productName = `Offline saree ${uniq()}`;

  test.beforeAll(async ({}, info) => {
    test.skip(info.project.name !== "desktop", "the counter laptop is a desktop");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const p = await pool.query<{ id: string }>(`insert into products (name) values ($1) returning id`, [productName]);
    const v = await pool.query<{ id: string; sku: string }>(
      `insert into product_variants (product_id, color, sku, barcode, selling_price, stock_qty)
       values ($1, 'Red', next_sku(), next_sku(), 300, 1) returning id, sku`,
      [p.rows[0].id],
    );
    await pool.query(`update product_variants set barcode = sku where id = $1`, [v.rows[0].id]);
    variantId = v.rows[0].id;
    sku = v.rows[0].sku;
  });
  test.afterAll(async () => {
    await pool?.end();
  });

  test("bill with no internet, sync when it is back, check and day end", async ({ page, context }) => {
    await setUpLaptop(page);
    await page.goto("/");
    await expect(bar(page)).toContainText("offline billing ready"); // offline screens are loaded

    // --- Internet goes down ---
    await context.setOffline(true);
    await expect(bar(page)).toContainText("Offline · you can still bill on this laptop");

    // Bill 1: scanned from the laptop copy, new customer
    const phone = `7${String(Date.now()).slice(-9)}`;
    await scan(page, sku);
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    await page.getByLabel("Customer phone").fill(phone);
    await expect(page.getByText("New customer. Add their name.")).toBeVisible();
    await page.getByLabel("Customer name").fill("Meena Offline");
    // Print right after saving: with no internet it prints from the laptop itself.
    // Headless Chromium can't show a print window: count the hidden print frames instead.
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
    await page.getByLabel("Print bill").check();
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    const no1 = await savedBillNo(page);
    expect(no1).toMatch(/^VGR-\d{4,}$/);
    await expect(lastBill(page)).toContainText("saved on this laptop");
    await expect(lastBill(page)).toContainText("printed");
    expect(await page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);
    await expect(lastBill(page)).toContainText("WhatsApp after sync");
    await expect(bar(page)).toContainText("Offline · 1 bill waiting on this laptop");
    await page.getByLabel("Print bill").uncheck();

    // Bill 2: walk-in, same item found by searching its name (stock will go below zero on sync)
    await page.getByLabel("Search items").fill(productName);
    await page.getByRole("button", { name: new RegExp(productName) }).first().click();
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    await page.getByLabel("Walk-in").check();
    // Paid part cash, part UPI (split works offline too)
    await page.getByRole("button", { name: "split", exact: true }).click();
    await page.getByLabel("Cash ₹").fill("100");
    await page.getByRole("button", { name: "Rest in UPI" }).click();
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    const no2 = await savedBillNo(page);
    await expect(lastBill(page)).toContainText("no phone, not sent on WhatsApp");
    expect(Number(no2.slice(4))).toBe(Number(no1.slice(4)) + 1);
    await expect(bar(page)).toContainText("2 bills waiting");

    // Keep a copy of bill 1 as the laptop will send it, for the duplicate test
    const firstBill = await idb<Record<string, unknown>>(page, `
      const all = await new Promise((r) => { const q = db.transaction("outbox").objectStore("outbox").getAll(); q.onsuccess = () => r(q.result); });
      return all.find((e) => e.bill.invoiceNo === ${JSON.stringify(no1)}).bill;`);

    // Meanwhile the price changes on the server
    await pool.query(`update product_variants set selling_price = 350 where id = $1`, [variantId]);

    // --- Internet back, but the server keeps failing: bills stay, day end refuses ---
    await page.route("**/api/offline/sync", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Server busy", permanent: false }) }));
    await context.setOffline(false);
    await page.goto("/bills/day-end");
    await expect(page.getByText("Not final yet: 2 bills are still waiting on this laptop.")).toBeVisible();
    // Offline billing can't be turned off on this laptop while bills are waiting
    await page.goto("/settings?tab=offline");
    await page.getByRole("button", { name: "Turn off offline billing on this laptop" }).click();
    await expect(page.getByText("Bills are still waiting on this laptop. Connect to the internet and let them sync first.")).toBeVisible();

    // --- Server answers again: both bills sync with their numbers ---
    await page.unroute("**/api/offline/sync");
    await bar(page).getByRole("button", { name: "Try now" }).click();
    await expect(bar(page)).toContainText(/Online · offline billing ready/, { timeout: 20_000 });
    await page.goto("/bills/day-end");
    await expect(page.getByRole("heading", { name: /Day end/ })).toBeVisible();
    await expect(page.getByText("Money kept")).toBeVisible();

    const saved = await pool.query<{ invoice_no: string; offline: boolean; needs_review: boolean; review_note: string | null; phone: string | null }>(
      `select i.invoice_no, i.offline_device_id is not null as offline, i.needs_review, i.review_note, c.phone
         from invoices i left join customers c on c.id = i.customer_id
        where i.invoice_no = any($1) order by i.invoice_no`,
      [[no1, no2]],
    );
    expect(saved.rows.map((r) => r.invoice_no)).toEqual([no1, no2]);
    expect(saved.rows.every((r) => r.offline)).toBe(true);
    expect(saved.rows[0].phone).toBe(phone);
    // Price changed while offline → saved anyway, marked for checking
    expect(saved.rows[0].needs_review).toBe(true);
    expect(saved.rows[0].review_note).toContain("was ₹300.00 on the laptop, now ₹350.00");
    const parts = await pool.query<{ mode: string; amount: string }>(
      `select p.mode, p.amount from invoice_payments p join invoices i on i.id = p.invoice_id where i.invoice_no = $1 order by p.mode`,
      [no2],
    );
    expect(parts.rows).toEqual([{ mode: "cash", amount: "100.00" }, { mode: "upi", amount: "200.00" }]);
    // Synced bill 1 is queued for WhatsApp (it was printed on the laptop, so no print job); bill 2 had no phone
    const jobs = await pool.query<{ invoice_no: string; kind: string }>(
      `select i.invoice_no, j.kind from bill_jobs j join invoices i on i.id = j.invoice_id where i.invoice_no = any($1) order by i.invoice_no`,
      [[no1, no2]],
    );
    expect(jobs.rows).toEqual([{ invoice_no: no1, kind: "whatsapp" }]);
    const stock = await pool.query<{ stock_qty: number }>(`select stock_qty from product_variants where id = $1`, [variantId]);
    expect(stock.rows[0].stock_qty).toBe(-1); // 1 in stock, 2 sold offline

    // Sending the same bill again never makes a second one
    const again = await page.request.post("/api/offline/sync", { data: firstBill });
    expect(await again.json()).toMatchObject({ ok: true, duplicate: true, invoiceNo: no1 });

    // The bill shows CHECK and the note; the owner marks it checked
    await page.goto(`/bills?status=review&q=${no1}`);
    await expect(page.locator("ul.divide-y > li", { hasText: no1 })).toContainText("CHECK");
    await page.locator("ul.divide-y > li a", { hasText: no1 }).click();
    await expect(page.getByText("Made offline. Please check this bill.")).toBeVisible();
    await page.getByRole("button", { name: "Mark checked" }).click();
    await expect(page.getByText("Made offline on the counter laptop and synced.")).toBeVisible();
  });

  test("the offline bill page works with no server, and its bill syncs later", async ({ page, context }) => {
    await setUpLaptop(page);
    await page.goto("/offline-bill");
    await expect(page.getByRole("heading", { name: "New Bill (offline)" })).toBeVisible();
    await expect(bar(page)).toContainText("offline billing ready");
    await context.setOffline(true);
    await scan(page, sku);
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    await page.getByLabel("Walk-in").check();
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    const no = await savedBillNo(page);
    // Back online: the laptop syncs by itself (no button needed)
    await context.setOffline(false);
    await expect(bar(page)).toContainText("offline billing ready", { timeout: 20_000 });
    const r = await pool.query(`select 1 from invoices where invoice_no = $1 and offline_device_id is not null`, [no]);
    expect(r.rowCount).toBe(1);
  });

  test("offline billing stops when numbers run out or the copy is a day old; turning off voids numbers", async ({ page, context }) => {
    await setUpLaptop(page);
    await page.goto("/");
    await expect(bar(page)).toContainText("offline billing ready");
    await context.setOffline(true);
    await expect(bar(page)).toContainText("Offline");

    // Copy more than a day old
    await idb(page, `
      const tx = db.transaction("kv", "readwrite"); const kv = tx.objectStore("kv");
      const s = await new Promise((r) => { const q = kv.get("snapshot"); q.onsuccess = () => r(q.result); });
      s.takenAt = new Date(Date.now() - 25 * 3600 * 1000).toISOString(); kv.put(s, "snapshot");
      await new Promise((r) => (tx.oncomplete = r));`);
    await scan(page, sku);
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    await page.getByLabel("Walk-in").check();
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    await expect(page.getByText("The laptop copy of products is more than a day old.")).toBeVisible();

    // Fresh copy again, but every reserved number used
    await idb(page, `
      const tx = db.transaction("kv", "readwrite"); const kv = tx.objectStore("kv");
      const get = (k) => new Promise((r) => { const q = kv.get(k); q.onsuccess = () => r(q.result); });
      const s = await get("snapshot"); s.takenAt = new Date().toISOString(); kv.put(s, "snapshot");
      const blocks = await get("blocks"); const used = [];
      for (const b of blocks) for (let n = b.fromSeq; n <= b.toSeq; n++) used.push(n);
      kv.put(used, "used");
      await new Promise((r) => (tx.oncomplete = r));`);
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    await expect(page.getByText("No offline bill numbers left. Connect to the internet to get more.")).toBeVisible();

    // Back online; give the numbers back (nothing was billed) and turn offline billing off
    await idb(page, `
      const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put([], "used");
      await new Promise((r) => (tx.oncomplete = r));`);
    await context.setOffline(false);
    await page.goto("/settings?tab=offline");
    await page.getByRole("button", { name: "Turn off offline billing on this laptop" }).click();
    await expect(page.getByText(/Offline billing turned off\. \d+ unused bill numbers are now void\./)).toBeVisible();
    await expect(page.getByRole("button", { name: "Use this laptop for offline billing" })).toBeVisible();
    await page.goto("/bills/void");
    await expect(page.locator("ul.divide-y > li").first()).toContainText("Reserved for an offline laptop and not used");
  });
});
