import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// P6-03 exchange (ADR 0012): items come back from a bill and new items go out on a new bill.
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test.describe.configure({ mode: "serial" });

test.describe("exchange", () => {
  let pool: pg.Pool;
  let userId: string;
  let invoiceId: string;
  let invoiceNo: string;
  let customerId: string;
  const v: Record<"a" | "b" | "c", { id: string; sku: string }> = {} as never;

  test.beforeAll(async ({}, info) => {
    test.skip(info.project.name !== "desktop", "database fixture runs once");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    userId = (await pool.query<{ id: string }>(`select id from "user" where email = 'owner@vgr.test'`)).rows[0].id;
    const name = `Exch ${uniq()}`;
    const p = await pool.query<{ id: string }>(`insert into products (name) values ($1) returning id`, [name]);
    for (const [k, color, price] of [["a", "Red", 100], ["b", "Blue", 150], ["c", "Green", 40]] as const) {
      const r = await pool.query<{ id: string; sku: string }>(
        `insert into product_variants (product_id, color, sku, barcode, selling_price, stock_qty)
         values ($1, $2, next_sku(), next_sku(), $3, 5) returning id, sku`,
        [p.rows[0].id, color, price],
      );
      await pool.query(`update product_variants set barcode = sku where id = $1`, [r.rows[0].id]);
      v[k] = r.rows[0];
    }
    const phone = `8${String(Date.now()).slice(-9)}`;
    const payload = {
      customer: { phone, name: `Exch Cust ${uniq()}` },
      subtotal: "200.00", bill_discount_type: null, bill_discount_value: "0", bill_discount_amount: "0.00",
      round_off: "0.00", grand_total: "200.00", payment_mode: "cash",
      items: [{ variant_id: v.a.id, item_name: `${name} Red`, mrp: null, qty: 2, rate: "100", discount_type: null, discount_value: "0", discount_amount: "0.00", line_total: "200.00" }],
    };
    const r = await pool.query<{ result: { id: string; invoice_no: string } }>(`select create_invoice($1::jsonb, $2) as result`, [JSON.stringify(payload), userId]);
    invoiceId = r.rows[0].result.id;
    invoiceNo = r.rows[0].result.invoice_no;
    customerId = (await pool.query<{ customer_id: string }>(`select customer_id from invoices where id = $1`, [invoiceId])).rows[0].customer_id;
  });

  test.afterAll(async () => {
    await pool?.end();
  });

  const stock = async (id: string) => (await pool.query<{ stock_qty: number }>(`select stock_qty from product_variants where id = $1`, [id])).rows[0].stock_qty;

  async function scan(page: Page, code: string) {
    await page.getByLabel("Scan barcode").fill(code);
    await page.keyboard.press("Enter");
  }

  test("one Red back for one Blue: credit ₹100, customer pays ₹50, both bills linked", async ({ page }) => {
    expect(await stock(v.a.id)).toBe(3);
    await login(page);
    await page.goto(`/bills/${invoiceId}`);
    await page.getByRole("link", { name: "Exchange for other items" }).click();
    await expect(page).toHaveURL(new RegExp(`/bills/${invoiceId}/exchange$`));
    await expect(page.getByRole("heading", { name: `Coming back from ${invoiceNo}` })).toBeVisible();
    await expect(page.getByText(`Same customer as ${invoiceNo}.`)).toBeVisible();

    // Save is off until something comes back and something new is added
    const saveBtn = page.getByRole("button", { name: /Save exchange/ }).first();
    await expect(saveBtn).toBeDisabled();
    await page.getByRole("button", { name: /One more .* coming back/ }).click();
    await expect(page.getByLabel("Coming back").getByText("₹100.00")).toBeVisible();

    await scan(page, v.b.sku);
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    await expect(page.getByText("Customer pays", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("₹50.00").first()).toBeVisible();
    await page.getByLabel("Reason for the exchange").fill("Size too small");
    await saveBtn.click();
    // Straight back to a new bill (no success page)
    await expect(page.getByText("Exchange saved. Customer pays ₹50.00.")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    // Stock: Red back +1, Blue out −1
    expect(await stock(v.a.id)).toBe(4);
    expect(await stock(v.b.id)).toBe(4);

    // The return is an exchange credit linked to the new bill, same customer
    const r = await pool.query<{ refund_mode: string; refund_amount: string; exchange_invoice_id: string; note: string }>(
      `select refund_mode, refund_amount, exchange_invoice_id, note from returns where invoice_id = $1`, [invoiceId]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ refund_mode: "exchange", refund_amount: "100.00", note: "Size too small" });
    const nb = await pool.query<{ customer_id: string; grand_total: string; invoice_no: string }>(
      `select customer_id, grand_total, invoice_no from invoices where id = $1`, [r.rows[0].exchange_invoice_id]);
    expect(nb.rows[0]).toMatchObject({ customer_id: customerId, grand_total: "150.00" });

    // Original bill links to the new one; the new one shows the credit and what was paid
    await page.goto(`/bills/${invoiceId}`);
    await expect(page.getByText(/Exchanged · credit ₹100\.00 used on/)).toBeVisible();
    await page.getByRole("link", { name: nb.rows[0].invoice_no }).click();
    await expect(page.getByText(`Exchange credit from ${invoiceNo}`)).toBeVisible();
    await expect(page.getByText("Customer paid")).toBeVisible();
    await expect(page.locator("dl").getByText("₹50.00")).toBeVisible();
  });

  test("the last Red back for a cheaper Green: give back ₹60; then nothing is left to exchange", async ({ page }) => {
    await login(page);
    await page.goto(`/bills/${invoiceId}/exchange`);
    await page.getByRole("button", { name: /One more .* coming back/ }).click();
    await scan(page, v.c.sku);
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    await expect(page.getByText("Give back", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Give back by" })).toBeVisible();
    await page.getByRole("button", { name: /Save exchange/ }).first().click();
    await expect(page.getByText("Exchange saved. Give back ₹60.00.")).toBeVisible();
    expect(await stock(v.a.id)).toBe(5);
    expect(await stock(v.c.id)).toBe(4);

    await page.goto(`/bills/${invoiceId}/exchange`);
    await expect(page.getByText("Everything on this bill has already come back.")).toBeVisible();
  });
});
