import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// Phase 8 stock: purchase entry (P8-07), stock count (P8-08), stock value (P8-09).
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

type Item = { id: string; sku: string };

/** A product with the given colours, each with stock and an optional cost. */
async function makeProduct(pool: pg.Pool, name: string, colours: { colour: string; stock: number; cost: number | null }[]): Promise<Item[]> {
  const p = await pool.query<{ id: string }>(`insert into products (name) values ($1) returning id`, [name]);
  const out: Item[] = [];
  for (const c of colours) {
    const r = await pool.query<Item>(
      `insert into product_variants (product_id, color, sku, barcode, selling_price, cost_price, stock_qty)
       select $1, $2, s, s, 500, $3, $4 from next_sku() s returning id, sku`,
      [p.rows[0].id, c.colour, c.cost, c.stock],
    );
    out.push(r.rows[0]);
  }
  return out;
}

const stockOf = async (pool: pg.Pool, id: string) =>
  (await pool.query<{ q: number; c: string | null }>(`select stock_qty as q, cost_price as c from product_variants where id = $1`, [id])).rows[0];

test.describe("stock tools", () => {
  test("purchase entry: many lines in one save, cost prices updated, labels for the purchase", async ({ page }) => {
    const u = uniq();
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const [red, blue] = await makeProduct(pool, `Buy Kurti ${u}`, [
        { colour: "Red", stock: 2, cost: 300 },
        { colour: "Blue", stock: 0, cost: null },
      ]);
      await login(page);
      await page.goto("/products/stock");
      await page.getByRole("link", { name: "New purchase" }).click();
      await expect(page).toHaveURL(/\/products\/purchases\/new/);
      await page.waitForLoadState("networkidle");

      await page.getByLabel("Supplier *").fill(`Ravi ${u}`);
      await page.getByLabel("Supplier bill no.").fill("221");
      const scan = page.getByLabel("Scan or search item");
      // Scanning Red twice makes one line with qty 2; its last cost is pre-filled
      await scan.fill(red.sku);
      await scan.press("Enter");
      await expect(page.getByLabel(`Quantity for Buy Kurti ${u} Red`)).toHaveValue("1");
      await scan.fill(red.sku);
      await scan.press("Enter");
      await expect(page.getByLabel(`Quantity for Buy Kurti ${u} Red`)).toHaveValue("2");
      await expect(page.getByLabel(`Cost each for Buy Kurti ${u} Red`)).toHaveValue("300");
      await page.getByLabel(`Cost each for Buy Kurti ${u} Red`).fill("320");
      // Blue found by name
      await scan.fill(`Buy Kurti ${u}`);
      await scan.press("Enter");
      await page.getByRole("list", { name: "Matching items" }).getByRole("button", { name: /Blue/ }).click();
      await page.getByLabel(`Quantity for Buy Kurti ${u} Blue`).fill("5");
      await page.getByLabel(`Cost each for Buy Kurti ${u} Blue`).fill("250.50");
      await expect(page.getByTestId("purchase-total")).toHaveText("₹1,892.50");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.getByRole("button", { name: "Save purchase" }).click();

      await expect(page).toHaveURL(/\/products\/purchases\/[0-9a-f-]{36}\?saved=1/);
      await expect(page.getByRole("status")).toContainText("7 pieces added to stock");
      await expect(page.getByTestId("purchase-total")).toHaveText("₹1,892.50");
      expect(await stockOf(pool, red.id)).toEqual({ q: 4, c: "320.00" });
      expect(await stockOf(pool, blue.id)).toEqual({ q: 5, c: "250.50" });
      const mv = await pool.query(`select type, qty_change, note, ref_purchase_id is not null as linked from stock_movements where variant_id = $1`, [blue.id]);
      expect(mv.rows).toEqual([{ type: "stock_in", qty_change: 5, note: `Purchase: Ravi ${u}, bill 221`, linked: true }]);

      // Listed, and labels pick every piece bought
      await page.goto(`/products/purchases?q=Ravi ${u}`);
      await expect(page.getByRole("list", { name: "Purchases" }).locator("li")).toHaveCount(1);
      await page.getByRole("link", { name: new RegExp(`Ravi ${u}`) }).click();
      await page.getByRole("link", { name: "Print 7 labels" }).click();
      await expect(page.getByText("7 labels · 1 sheet")).toBeVisible();

      // Nothing to save on an empty list
      await page.goto("/products/purchases/new");
      await expect(page.getByRole("button", { name: "Save purchase" })).toBeDisabled();
    } finally {
      await pool.end();
    }
  });

  test("stock count survives a reload and corrects only the counted items; stock value shows", async ({ page }) => {
    const u = uniq();
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const [a, b, untouched] = await makeProduct(pool, `Count Saree ${u}`, [
        { colour: "Gold", stock: 5, cost: 1000 },
        { colour: "Pink", stock: 1, cost: null },
        { colour: "Grey", stock: 7, cost: 900 },
      ]);
      await login(page);
      await page.goto("/products/stock");
      // Stock value cards for the owner
      const value = page.getByRole("region", { name: "Stock value" });
      await expect(value).toContainText("Pieces in stock");
      await expect(value).toContainText("Items without cost price");

      await page.getByRole("navigation", { name: "Stock sections" }).getByRole("link", { name: "Stock count" }).click();
      await expect(page).toHaveURL(/\/products\/stock\/count/);
      const scan = page.getByLabel("Scan or search");
      for (let i = 0; i < 3; i++) {
        await scan.fill(a.sku);
        await scan.press("Enter");
        await expect(page.getByLabel(`Counted for Count Saree ${u} Gold`)).toHaveValue(String(i + 1));
      }
      await scan.fill(b.sku);
      await scan.press("Enter");
      const rows = page.getByRole("region", { name: "Counted items" }).locator("li");
      await expect(rows.filter({ hasText: "Gold" }).getByTestId("count-diff")).toHaveText("2 missing");
      await expect(rows.filter({ hasText: "Pink" }).getByTestId("count-diff")).toHaveText("matches");

      // Reload: the count is still there
      await page.reload();
      await expect(page.getByLabel(`Counted for Count Saree ${u} Gold`)).toHaveValue("3");
      await page.getByLabel(`One more Count Saree ${u} Pink`).click();
      await expect(rows.filter({ hasText: "Pink" }).getByTestId("count-diff")).toHaveText("1 more");
      await expect(page.getByText("2 to correct")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await page.getByRole("button", { name: "Apply count" }).click();
      await page.getByRole("button", { name: "Yes, apply" }).click();
      await expect(page.getByText("Stock corrected for 2 items. 0 already matched.")).toBeVisible();
      await expect(page.getByRole("region", { name: "Counted items" })).toHaveCount(0);

      expect((await stockOf(pool, a.id)).q).toBe(3);
      expect((await stockOf(pool, b.id)).q).toBe(2);
      expect((await stockOf(pool, untouched.id)).q).toBe(7);
      const mv = await pool.query(`select qty_change, note from stock_movements where variant_id = $1`, [a.id]);
      expect(mv.rows).toEqual([{ qty_change: -2, note: "Stock count" }]);

      // Cleared after apply, also after a reload
      await page.reload();
      await expect(page.getByText("Count one shelf or the whole shop.")).toBeVisible();
    } finally {
      await pool.end();
    }
  });
});
