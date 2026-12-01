import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { unzipSync, strFromU8 } from "fflate";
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
  let invoiceNo: string;
  let customerId: string;
  let phone: string;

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

    phone = `9${String(Date.now()).slice(-9)}`;
    const payload = {
      customer: { phone, name: `Return Cust ${uniq()}` },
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
    const r = await pool.query<{ result: { id: string; invoice_no: string } }>(
      `select create_invoice($1::jsonb, $2) as result`,
      [JSON.stringify(payload), userId],
    );
    invoiceId = r.rows[0].result.id;
    invoiceNo = r.rows[0].result.invoice_no;
    customerId = (await pool.query<{ customer_id: string }>(`select customer_id from invoices where id = $1`, [invoiceId])).rows[0]
      .customer_id;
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

  test("a bill with returns cannot be cancelled", async ({ page }) => {
    await login(page);
    await page.goto(`/bills/${invoiceId}`);
    await expect(page.getByText("This bill has returns, so it can't be cancelled.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel this bill" })).toHaveCount(0);
    // The database refuses it too, and nothing changes
    await expect(pool.query(`select cancel_invoice($1, $2)`, [invoiceId, userId])).rejects.toThrow(/has returns/);
    const st = await pool.query<{ status: string }>(`select status from invoices where id = $1`, [invoiceId]);
    expect(st.rows[0].status).toBe("paid");
    expect(await stock()).toBe(4);
  });

  test("refunds show on the dashboard, the customer, the returns CSV and the backup", async ({ page }) => {
    await login(page);

    // Dashboard: today's sales card says how much was refunded
    await page.goto("/dashboard");
    const todayCard = page.locator("section[aria-label='Key numbers'] > div", { hasText: "Today's sales" });
    await expect(todayCard).toContainText("refunded");

    // Customer: ₹200 bill, ₹100 refunded → ₹100 spent
    await page.goto(`/customers/${customerId}`);
    await expect(page.locator("div", { hasText: /^Total spent/ }).first()).toContainText("₹100.00");

    // Returns CSV lists this bill
    const csv = await page.request.get("/api/export/returns");
    expect(csv.status()).toBe(200);
    const text = await csv.text();
    expect(text).toContain(invoiceNo);
    expect(text).toContain("Return test item");

    // Backup zip has returns.csv and return_items.csv with this return
    const zip = await page.request.get("/api/export/backup");
    const files = unzipSync(new Uint8Array(await zip.body()));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["returns.csv", "return_items.csv"]));
    expect(strFromU8(files["returns.csv"])).toContain(invoiceId);
    expect(strFromU8(files["return_items.csv"]).trim().split("\n").length).toBeGreaterThan(1);
  });

  test("the bill, the lists and the Returns page show the return; the customer can be edited and sent the bill", async ({ page }) => {
    await login(page);

    // Bill page: badge, refunded and net paid
    await page.goto(`/bills/${invoiceId}`);
    await expect(page.getByText("RETURNED", { exact: true })).toBeVisible();
    await expect(page.getByText("Net paid")).toBeVisible();
    await expect(page.locator("dl").getByText("− ₹100.00")).toBeVisible();

    // Bills list: badge and net amount "of" the bill total
    await page.goto(`/bills?q=${invoiceNo}`);
    const row = page.locator("ul.divide-y > li", { hasText: invoiceNo });
    await expect(row).toContainText("RETURNED");
    await expect(row).toContainText("of ₹200.00");

    // Returns page lists it
    await page.goto("/bills");
    await page.getByRole("link", { name: "Returns" }).click();
    await expect(page).toHaveURL(/\/bills\/returns$/);
    const ret = page.locator("ul.divide-y > li", { hasText: invoiceNo });
    await expect(ret).toContainText("− ₹100.00");
    await expect(ret).toContainText("1 × Return test item");

    // Customer: edit address and notes; phone is fixed
    await page.goto(`/customers/${customerId}`);
    await page.getByRole("button", { name: "Edit details" }).click();
    await expect(page.getByLabel("Phone")).toBeDisabled();
    await page.getByLabel("Address").fill("12 Main Road, Veppur");
    await page.getByLabel("Notes").fill("Blouse size 38");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("12 Main Road, Veppur")).toBeVisible();
    await expect(page.getByText("Notes: Blouse size 38")).toBeVisible();

    // WhatsApp from the customer's bill list opens their chat with the bill link (laptop)
    const popupPromise = page.waitForEvent("popup");
    await page.getByRole("button", { name: `Send ${invoiceNo} on WhatsApp` }).click();
    const popup = await popupPromise;
    await expect.poll(() => popup.url()).toContain("phone=");
    expect(new URL(popup.url()).searchParams.get("phone")).toBe(`91${phone}`);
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
