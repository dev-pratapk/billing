import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// Phase 6 returns: a bill sold in the DB, returned through the bill page. Desktop project only.
config({ path: ".env.local" });

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test.describe.configure({ mode: "serial" });

test.describe("returns on a bill", () => {
  let pool: pg.Pool;
  let userId: string;
  let variantId: string;
  let invoiceId: string;

  test.beforeAll(async ({}, info) => {
    test.skip(info.project.name !== "desktop", "database fixture runs once");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const u = await pool.query<{ id: string }>(`select id from "user" where email = 'owner@vgr.test'`);
    userId = u.rows[0]?.id;
    expect(userId, "seed the owner first: pnpm seed:owner").toBeTruthy();

    const p = await pool.query<{ id: string }>(`insert into products (name) values ($1) returning id`, [`Return test ${uniq()}`]);
    const v = await pool.query<{ id: string }>(
      `insert into product_variants (product_id, color, sku, barcode, selling_price, stock_qty)
       values ($1, 'Test', next_sku(), next_sku(), 100, 5) returning id`,
      [p.rows[0].id],
    );
    variantId = v.rows[0].id;
    await pool.query(`update product_variants set barcode = sku where id = $1`, [variantId]);

    const payload = {
      customer: null,
      subtotal: "200.00",
      bill_discount_type: null,
      bill_discount_value: "0",
      bill_discount_amount: "0.00",
      round_off: "0.00",
      grand_total: "200.00",
      payment_mode: "cash",
      items: [
        {
          variant_id: variantId,
          item_name: "Return test item",
          mrp: null,
          qty: 2,
          rate: "100",
          discount_type: null,
          discount_value: "0",
          discount_amount: "0.00",
          line_total: "200.00",
        },
      ],
    };
    const r = await pool.query<{ result: { id: string } }>(`select create_invoice($1::jsonb, $2) as result`, [
      JSON.stringify(payload),
      userId,
    ]);
    invoiceId = r.rows[0].result.id;
  });

  test.afterAll(async () => {
    await pool?.end();
  });

  const stock = async () =>
    (await pool.query<{ stock_qty: number }>(`select stock_qty from product_variants where id = $1`, [variantId])).rows[0]
      .stock_qty;

  test("returning one of two items refunds its paid share and puts stock back", async ({ page }) => {
    expect(await stock()).toBe(3); // 5 in, 2 sold

    await login(page);
    await page.goto(`/bills/${invoiceId}`);
    await expect(page.getByRole("heading", { name: "Returns" })).toBeVisible();

    await page.getByLabel("Return quantity for Return test item").fill("1");
    await expect(page.getByText("₹100.00", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Record return" }).click();

    await expect(page.getByText(/Return recorded/)).toBeVisible();
    await expect(page.getByText(/Refund ₹100\.00 · CASH/)).toBeVisible();
    expect(await stock()).toBe(4);
  });

  test("a return past the window is refused", async ({ page }) => {
    // Window of 7 days, and the bill is 10 days old.
    await pool.query(`update settings set return_window_days = 7 where id = 1`);
    await pool.query(`update invoices set invoice_date = now() - interval '10 days' where id = $1`, [invoiceId]);
    try {
      await login(page);
      await page.goto(`/bills/${invoiceId}`);
      await expect(page.getByText("The return window of 7 days for this bill has passed.")).toBeVisible();
      expect(await stock()).toBe(4);
    } finally {
      await pool.query(`update settings set return_window_days = 15 where id = 1`);
      await pool.query(`update invoices set invoice_date = now() where id = $1`, [invoiceId]);
    }
  });
});
