import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import pg from "pg";

// P2-07: create_invoice and cancel_invoice against a real database (not through the UI).
// Uses DATABASE_URL from .env.local (the dev database). Desktop project only.
config({ path: ".env.local" });

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test.describe.configure({ mode: "serial" });

test.describe("create_invoice / cancel_invoice on a real database", () => {
  let pool: pg.Pool;
  let userId: string;
  let variantId: string;
  let sku: string;

  test.beforeAll(async ({}, info) => {
    test.skip(info.project.name !== "desktop", "database test runs once");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const u = await pool.query<{ id: string }>(`select id from "user" where email = 'owner@vgr.test'`);
    userId = u.rows[0]?.id;
    expect(userId, "seed the owner first: pnpm seed:owner").toBeTruthy();

    const p = await pool.query<{ id: string }>(
      `insert into products (name) values ($1) returning id`,
      [`DB test ${uniq()}`],
    );
    const v = await pool.query<{ id: string; sku: string }>(
      `insert into product_variants (product_id, color, sku, barcode, selling_price, stock_qty)
       values ($1, 'Test', next_sku(), next_sku(), 100, 5) returning id, sku`,
      [p.rows[0].id],
    );
    variantId = v.rows[0].id;
    sku = v.rows[0].sku;
    // barcode must equal sku in this helper; fix in one statement below
    await pool.query(`update product_variants set barcode = sku where id = $1`, [variantId]);
  });

  test.afterAll(async () => {
    await pool?.end();
  });

  const stock = async () =>
    (await pool.query<{ stock_qty: number }>(`select stock_qty from product_variants where id = $1`, [variantId])).rows[0]
      .stock_qty;

  const payload = (qty: number, rate: string, extra: Record<string, unknown> = {}) => {
    const lineTotal = (qty * Number(rate)).toFixed(2);
    return {
      customer: null,
      subtotal: lineTotal,
      bill_discount_type: null,
      bill_discount_value: "0",
      bill_discount_amount: "0.00",
      round_off: "0.00",
      grand_total: lineTotal,
      payment_mode: "cash",
      items: [
        {
          variant_id: variantId,
          item_name: "DB test item",
          mrp: null,
          qty,
          rate,
          discount_type: null,
          discount_value: "0",
          discount_amount: "0.00",
          line_total: lineTotal,
        },
      ],
      ...extra,
    };
  };

  test("a sale saves the bill, takes stock down and writes a movement", async () => {
    const before = await stock();
    const r = await pool.query<{ result: { id: string; invoice_no: string } }>(
      `select create_invoice($1::jsonb, $2) as result`,
      [JSON.stringify(payload(2, "100")), userId],
    );
    const { id, invoice_no } = r.rows[0].result;
    expect(invoice_no).toMatch(/^VGR-\d{4,}$/);
    expect(await stock()).toBe(before - 2);
    const mv = await pool.query(
      `select type, qty_change from stock_movements where ref_invoice_id = $1`,
      [id],
    );
    expect(mv.rows).toEqual([{ type: "sale", qty_change: -2 }]);
  });

  test("a bill whose totals do not add up is refused, with no stock change and no bill number used", async () => {
    const before = await stock();
    const seqBefore = (await pool.query(`select last_invoice_seq from settings where id = 1`)).rows[0].last_invoice_seq;
    const bad = payload(1, "100", { grand_total: "90.00" });
    await expect(
      pool.query(`select create_invoice($1::jsonb, $2)`, [JSON.stringify(bad), userId]),
    ).rejects.toThrow(/does not add up/);
    const badSubtotal = payload(1, "100", { subtotal: "50.00", grand_total: "50.00" });
    await expect(
      pool.query(`select create_invoice($1::jsonb, $2)`, [JSON.stringify(badSubtotal), userId]),
    ).rejects.toThrow(/does not match/);
    expect(await stock()).toBe(before);
    expect((await pool.query(`select last_invoice_seq from settings where id = 1`)).rows[0].last_invoice_seq).toBe(seqBefore);
  });

  test("a sale can take stock below zero (warning, never a block)", async () => {
    await pool.query(`update product_variants set stock_qty = 0 where id = $1`, [variantId]);
    await pool.query(`select create_invoice($1::jsonb, $2)`, [JSON.stringify(payload(1, "100")), userId]);
    expect(await stock()).toBe(-1);
  });

  test("cancelling restores stock, logs sale_cancel, and cannot happen twice", async () => {
    const r = await pool.query<{ id: string }>(
      `select id from invoices where status = 'paid' order by invoice_date desc limit 1`,
    );
    const invoiceId = r.rows[0].id;
    const before = await stock();
    await pool.query(`select cancel_invoice($1, $2)`, [invoiceId, userId]);
    expect(await stock()).toBe(before + 1);
    const cancelled = await pool.query(`select status from invoices where id = $1`, [invoiceId]);
    expect(cancelled.rows[0].status).toBe("cancelled");
    const mv = await pool.query(
      `select type from stock_movements where ref_invoice_id = $1 order by created_at desc limit 1`,
      [invoiceId],
    );
    expect(mv.rows[0].type).toBe("sale_cancel");
    await expect(pool.query(`select cancel_invoice($1, $2)`, [invoiceId, userId])).rejects.toThrow(/already cancelled/);
    expect(await stock()).toBe(before + 1);
  });

  test("the bill's own SKU is what a scanner would send", async () => {
    expect(sku).toMatch(/^VGR\d{6}$/);
  });
});
