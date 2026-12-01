import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// Phase 3: PDF, public bill link, WhatsApp, print. Runs against whichever server E2E_BASE_URL points at.
config({ path: ".env.local" });

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const randomMobile = () => `9${Math.floor(100000000 + Math.random() * 899999999)}`;

async function createProduct(page: Page, name: string, color: string, price: string) {
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  const card = page.locator("section.space-y-4 > div.rounded-xl").first();
  await card.getByLabel("Colour").fill(color);
  await card.getByLabel(/Selling price/).fill(price);
  await card.getByLabel("Opening stock").fill("20");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  return (await page.locator("ul.grid > li", { hasText: name }).locator("p.font-mono").first().innerText()).trim();
}

/** Saves one bill for a customer (or walk-in) and returns the success-screen data. */
async function saveBill(page: Page, sku: string, phone: string | null) {
  await page.goto("/");
  await page.getByLabel("Scan barcode").fill(sku);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
  if (phone) {
    await page.getByLabel("Customer phone").fill(phone);
    await page.getByLabel("Customer name").fill("Priya Share");
  } else {
    await page.getByLabel("Walk-in").check();
  }
  await page.getByRole("button", { name: /Save bill/ }).first().click();
  await expect(page.getByText("Bill saved")).toBeVisible();
  const invoiceNo = (await page.getByText(/^VGR-\d{4,}$/).innerText()).trim();
  return { invoiceNo };
}

async function waitForUpload(page: Page) {
  // The PDF is generated and stored before the WhatsApp button is enabled.
  await expect(page.getByRole("button", { name: "Send on WhatsApp" })).toBeEnabled({ timeout: 30_000 });
}

test.describe("Phase 3: bill PDF, public link, WhatsApp, print", () => {
  test("a saved bill gets a PDF that the public link serves", async ({ page, request }) => {
    const name = `Share ${uniq()}`;
    await login(page);
    const sku = await createProduct(page, name, "Maroon", "1500");
    const phone = randomMobile();
    const { invoiceNo } = await saveBill(page, sku, phone);
    await waitForUpload(page);

    const linkText = await page.getByRole("link", { name: /\/b\/[a-f0-9]{64}/ }).innerText();
    const token = linkText.split("/b/")[1].trim();
    expect(token).toMatch(/^[a-f0-9]{64}$/);

    // The public link works without a login
    const pub = await request.get(`/b/${token}`, { headers: { cookie: "" } });
    expect(pub.status()).toBe(200);
    expect(pub.headers()["content-type"]).toContain("application/pdf");
    const body = (await pub.body()).toString("latin1");
    expect(body.startsWith("%PDF")).toBe(true);
    expect(body).toContain(invoiceNo);
    expect(body).toContain("Grand Total");
    expect(body).toMatch(/MediaBox \[0 0 595\.2[78]\d* 841\.8[89]\d*\]/); // A4 (jsPDF writes float noise)
  });

  test("download gives the file name VGR-0001_CustomerName.pdf", async ({ page }) => {
    await login(page);
    const sku = await createProduct(page, `Dl ${uniq()}`, "Olive", "250");
    const { invoiceNo } = await saveBill(page, sku, randomMobile());
    await waitForUpload(page);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
    expect(download.suggestedFilename()).toBe(`${invoiceNo}_Priya_Share.pdf`);
  });

  test("WhatsApp opens the customer's chat with the bill link (laptop)", async ({ page }) => {
    await login(page);
    const sku = await createProduct(page, `Wa ${uniq()}`, "Navy", "900");
    const phone = randomMobile();
    await saveBill(page, sku, phone);
    await waitForUpload(page);

    const popupPromise = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Send on WhatsApp" }).click();
    const popup = await popupPromise;
    // The browser may follow wa.me to api.whatsapp.com/send; both carry the number and the text.
    await expect.poll(() => popup.url()).toContain("phone=");
    const url = new URL(popup.url());
    expect(url.searchParams.get("phone")).toBe(`91${phone}`);
    const text = url.searchParams.get("text") ?? "";
    expect(text).toContain("Priya Share");
    expect(text).toMatch(/VGR-\d{4,}/);
    expect(text).toMatch(/\/b\/[a-f0-9]{64}/);

    // The send is recorded on the bill (whatsapp_sent_at)
    await expect
      .poll(async () => {
        const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
        try {
          const r = await pool.query(`select whatsapp_sent_at from invoices where invoice_no = $1`, [text.match(/VGR-\d{4,}/)?.[0]]);
          return r.rows[0]?.whatsapp_sent_at !== null && r.rows[0]?.whatsapp_sent_at !== undefined;
        } finally {
          await pool.end();
        }
      }, { timeout: 15_000 })
      .toBe(true);
  });

  test("a walk-in bill has no WhatsApp button, but still has PDF and print", async ({ page }) => {
    await login(page);
    const sku = await createProduct(page, `Walk ${uniq()}`, "Grey", "300");
    await saveBill(page, sku, null);
    await expect(page.getByRole("button", { name: "Print A4" })).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Send on WhatsApp" })).toBeDisabled();
    await expect(page.getByText("No phone number on this bill")).toBeVisible();
    await expect(page.getByRole("button", { name: "Print A4" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Print 80 mm" })).toBeEnabled();
  });

  test("public link: unknown token is 404, bad format is 404, cancelled bill is 410", async ({ page, request }) => {
    const unknown = await request.get(`/b/${"0".repeat(64)}`, { headers: { cookie: "" } });
    expect(unknown.status()).toBe(404);
    const bad = await request.get("/b/not-a-token", { headers: { cookie: "" } });
    expect(bad.status()).toBe(404);

    await login(page);
    const sku = await createProduct(page, `Cancel ${uniq()}`, "Rust", "100");
    await saveBill(page, sku, randomMobile());
    await waitForUpload(page);
    const token = (await page.getByRole("link", { name: /\/b\/[a-f0-9]{64}/ }).innerText()).split("/b/")[1].trim();

    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      await pool.query(
        `select cancel_invoice((select id from invoices where share_token = $1), (select id from "user" where email = 'owner@vgr.test'))`,
        [token],
      );
    } finally {
      await pool.end();
    }
    const cancelled = await request.get(`/b/${token}`, { headers: { cookie: "" } });
    expect(cancelled.status()).toBe(410);
  });

  test("uploading a PDF needs a login", async ({ request }) => {
    const res = await request.post(`/api/bills/00000000-0000-4000-8000-000000000000/pdf`, {
      headers: { cookie: "", "content-type": "application/pdf" },
      data: Buffer.from("%PDF-1.4 test"),
    });
    expect(res.status()).toBe(401);
  });
});
