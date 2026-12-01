import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// Phase 8 billing and customers: split payment (P8-10), hold bill (P8-11), add customer (P8-12).
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function makeItem(pool: pg.Pool, name: string, price: number): Promise<string> {
  const p = await pool.query<{ id: string }>(`insert into products (name) values ($1) returning id`, [name]);
  const v = await pool.query<{ sku: string }>(
    `insert into product_variants (product_id, sku, barcode, selling_price, stock_qty) select $1, s, s, $2, 10 from next_sku() s returning sku`,
    [p.rows[0].id, price],
  );
  return v.rows[0].sku;
}

async function scan(page: Page, code: string) {
  await page.getByLabel("Scan barcode").fill(code);
  await page.keyboard.press("Enter");
}
const cart = (page: Page) => page.getByLabel("Items in this bill").locator("li");

test("split payment: amounts must add up; saved per mode and shown on the bill", async ({ page }) => {
  const u = uniq();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const sku = await makeItem(pool, `Split Saree ${u}`, 1200);
    await login(page);
    await scan(page, sku);
    await expect(page.getByLabel("Totals")).toContainText("₹1,200.00");
    await page.getByRole("button", { name: "split", exact: true }).click();
    await page.getByLabel("Cash ₹").fill("500");
    await expect(page.getByTestId("split-left")).toHaveText("₹700.00 left to collect");
    // Saving before it adds up is refused with the reason
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    await expect(page.locator("main [role=alert]").filter({ hasText: "Split is ₹700 short of the bill." })).toBeVisible();
    await page.getByRole("button", { name: "Rest in UPI" }).click();
    await expect(page.getByLabel("UPI ₹")).toHaveValue("700");
    await expect(page.getByTestId("split-left")).toHaveText("Adds up to the bill");
    await page.getByRole("button", { name: /Save bill/ }).first().click();
    await expect(page.getByText("Bill saved")).toBeVisible();

    const r = await pool.query<{ id: string; invoice_no: string; payment_mode: string; parts: string }>(
      `select i.id, i.invoice_no, i.payment_mode, string_agg(p.mode || ':' || p.amount, ',' order by p.mode) as parts
         from invoices i join invoice_items ii on ii.invoice_id = i.id join invoice_payments p on p.invoice_id = i.id
        where ii.item_name like $1 group by i.id`,
      [`Split Saree ${u}%`],
    );
    expect(r.rows).toEqual([expect.objectContaining({ payment_mode: "mixed", parts: "cash:500.00,upi:700.00" })]);
    await page.goto(`/bills/${r.rows[0].id}`);
    await expect(page.getByText("Cash ₹500 + UPI ₹700")).toBeVisible();
    // The UPI filter finds a split that includes UPI
    await page.goto(`/bills?pay=upi&q=${r.rows[0].invoice_no}`);
    await expect(page.locator("main li", { hasText: r.rows[0].invoice_no }).first()).toContainText("Split");
    await page.goto(`/bills?pay=card&q=${r.rows[0].invoice_no}`);
    await expect(page.locator("main li", { hasText: r.rows[0].invoice_no })).toHaveCount(0);
  } finally {
    await pool.end();
  }
});

test("hold a bill, bill the next customer, resume the held one (it survives a reload)", async ({ page }) => {
  const u = uniq();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await makeItem(pool, `Hold Kurti ${u}`, 650);
    const second = await makeItem(pool, `Next Dupatta ${u}`, 300);
    await login(page);
    await scan(page, first);
    await expect(cart(page)).toContainText(`Hold Kurti ${u}`);
    await page.getByRole("button", { name: "Hold", exact: true }).click();
    await expect(page.getByText("Scan an item, or search for one above.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Held (1)" })).toBeVisible();

    await page.reload();
    await scan(page, second);
    await expect(cart(page)).toContainText(`Next Dupatta ${u}`);
    await page.getByRole("button", { name: "Held (1)" }).click();
    await page.getByRole("list", { name: "Held bills" }).getByRole("button", { name: "Resume" }).click();
    // The held bill is back; the one on screen was held so nothing is lost
    await expect(cart(page)).toContainText(`Hold Kurti ${u}`);
    await expect(cart(page)).not.toContainText(`Next Dupatta ${u}`);
    await page.getByRole("button", { name: "Held (1)" }).click();
    await expect(page.getByRole("list", { name: "Held bills" })).toContainText("1 item · ₹300.00");
  } finally {
    await pool.end();
  }
});

test("add a customer from Customers; the same phone again opens the saved one", async ({ page }) => {
  const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const name = `Walk Cust ${uniq()}`;
  await login(page);
  await page.goto("/customers");
  await page.getByRole("link", { name: "Add customer" }).click();
  await page.getByLabel("Phone *").fill(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Notes").fill("Blouse size 38");
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Blouse size 38")).toBeVisible();

  await page.goto("/customers/new");
  await page.getByLabel("Phone *").fill(phone);
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page.locator("form [role=alert]")).toContainText(`${phone} is already saved as ${name}.`);
  await page.getByRole("link", { name: "Open this customer" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();

  // Billing finds the new customer by phone
  await page.goto("/");
  await page.getByLabel(/Customer phone/).fill(phone);
  await expect(page.getByText("0 earlier bills")).toBeVisible();
  await expect(page.getByLabel(/Customer name/)).toHaveValue(name);
});
