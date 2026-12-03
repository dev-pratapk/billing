import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// UX polish batch (ADR 0021): dashboard, products list and filters, bills chips and totals,
// customers not seen, quick tiles on New Bill, backup reminder, logout confirm.
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const pool = () => new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function item(p: pg.Pool, name: string, o: { price?: number; stock?: number; cost?: number | null; colour?: string; threshold?: number | null; createdDaysAgo?: number } = {}) {
  const prod = await p.query<{ id: string }>(`insert into products (name, created_at) values ($1, now() - make_interval(days => $2)) returning id`, [name, o.createdDaysAgo ?? 0]);
  const v = await p.query<{ id: string; sku: string }>(
    `insert into product_variants (product_id, color, sku, barcode, selling_price, cost_price, stock_qty, low_stock_threshold)
     select $1, $2, s, s, $3, $4, $5, $6 from next_sku() s returning id, sku`,
    [prod.rows[0].id, o.colour ?? "Red", o.price ?? 500, o.cost === undefined ? null : o.cost, o.stock ?? 10, o.threshold ?? null],
  );
  return { productId: prod.rows[0].id, ...v.rows[0] };
}

async function billItem(page: Page, sku: string, phone: string | null) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Scan barcode").fill(sku);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
  if (phone) await page.getByLabel("Customer phone").fill(phone);
  else await page.getByLabel("Walk-in").check();
  await page.getByRole("button", { name: /Save bill/ }).first().click();
  await expect(page.getByText("Scan an item, or search for one above.")).toBeVisible();
}

test.describe("dashboard", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "shop-wide numbers; once"));

  test("profit, vs yesterday, cash today, below-zero chip with Set all to 0, not sold in 30 days", async ({ page }) => {
    const u = uniq();
    const p = pool();
    try {
      // Stock to sell (cost 300, price 500) and an item that has not sold for a long time
      const sold = await item(p, `Dash Sold ${u}`, { price: 500, cost: 300, stock: 5 });
      const dead = await item(p, `Dash Dead ${u}`, { price: 9999, stock: 4, createdDaysAgo: 90 });
      const neg = await item(p, `Dash Neg ${u}`, { stock: -3 });
      await login(page);
      await billItem(page, sold.sku, null);

      await page.goto("/dashboard");
      await expect(page.getByRole("region", { name: "Key numbers" })).toContainText("Today · sales");
      await expect(page.getByRole("region", { name: "Key numbers" })).toContainText("Today · profit");
      await expect(page.getByRole("region", { name: "Key numbers" })).toContainText("Cash today");
      // Nothing sold yesterday in a fresh day: it says so, instead of a made-up percentage
      await expect(page.getByRole("region", { name: "Key numbers" })).toContainText(/yesterday/);

      // Items below zero: a short notice, the list is folded away
      const alert = page.getByRole("alert").filter({ hasText: "below zero" });
      await expect(alert).toBeVisible();
      await expect(alert.getByText(`Dash Neg ${u}`)).toBeHidden();
      await alert.getByText("Show the list").click();
      await expect(alert.getByText(`Dash Neg ${u}`)).toBeVisible();

      // Dead stock lists the old unsold item with what it ties up
      const deadSection = page.getByRole("heading", { name: /Not sold in 30 days/ }).locator("..");
      await expect(deadSection).toContainText(`Dash Dead ${u}`);
      await expect(deadSection).toContainText("₹39,996.00");

      // Set all to 0 (asks first), as a stock count
      page.once("dialog", (d) => void d.accept());
      await alert.getByRole("button", { name: "Set all to 0" }).click();
      await expect.poll(async () => (await p.query(`select stock_qty from product_variants where id = $1`, [neg.id])).rows[0].stock_qty, { timeout: 15_000 }).toBe(0);
      const mv = await p.query(`select type, qty_change, note from stock_movements where variant_id = $1`, [neg.id]);
      expect(mv.rows).toEqual([{ type: "adjustment", qty_change: 3, note: "Stock count: Below zero set to 0" }]);
      void dead;
    } finally {
      await p.end();
    }
  });

  test("a backup reminder shows until a backup is downloaded", async ({ page }) => {
    const p = pool();
    try {
      await p.query(`update settings set last_backup_at = null where id = 1`);
      await login(page);
      await page.goto("/dashboard");
      const note = page.getByRole("status", { name: "Backup reminder" });
      await expect(note).toContainText("No backup taken yet.");
      const [dl] = await Promise.all([page.waitForEvent("download"), note.getByRole("link", { name: "Download backup" }).click()]);
      expect(dl.suggestedFilename()).toMatch(/^vgr-backup_\d{4}-\d{2}-\d{2}\.zip$/);
      await page.goto("/dashboard");
      await expect(page.getByRole("status", { name: "Backup reminder" })).toHaveCount(0);
      // Seven days old: it comes back
      await p.query(`update settings set last_backup_at = now() - interval '8 days' where id = 1`);
      await page.goto("/dashboard");
      await expect(page.getByRole("status", { name: "Backup reminder" })).toContainText("Last backup was 8 days ago.");
      await p.query(`update settings set last_backup_at = now() where id = 1`);
    } finally {
      await p.end();
    }
  });
});

test.describe("products screen", () => {
  test("stock filter chips, list view, and the search box is full width", async ({ page }) => {
    const u = uniq();
    const p = pool();
    try {
      await item(p, `Flt Plenty ${u}`, { stock: 50, threshold: 2 });
      await item(p, `Flt Low ${u}`, { stock: 1, threshold: 2 });
      await item(p, `Flt Out ${u}`, { stock: 0, threshold: 2 });
      await login(page);
      await page.goto(`/products?q=${u}`);
      await page.waitForLoadState("networkidle");
      await expect(page.getByLabel("Search products")).toHaveAttribute("placeholder", "Search name, barcode, size or colour");
      const box = await page.getByLabel("Search products").boundingBox();
      expect(box!.width).toBeGreaterThan(300);

      const group = page.getByRole("group", { name: "Stock filter" });
      await group.getByRole("button", { name: "Low stock" }).click();
      await expect(page).toHaveURL(/stock=low/);
      await expect(page.getByText(`Flt Low ${u}`)).toBeVisible();
      await expect(page.getByText(`Flt Out ${u}`)).toBeVisible(); // low includes out
      await expect(page.getByText(`Flt Plenty ${u}`)).toHaveCount(0);
      await group.getByRole("button", { name: "Out of stock" }).click();
      await expect(page).toHaveURL(/stock=out/);
      await expect(page.getByText(`Flt Out ${u}`)).toBeVisible();
      await expect(page.getByText(`Flt Low ${u}`)).toHaveCount(0);

      // List view keeps the filters and shows one row per product
      await group.getByRole("button", { name: "All" }).click();
      await page.getByRole("group", { name: "View" }).getByRole("button", { name: "List" }).click();
      await expect(page).toHaveURL(/view=list/);
      const list = page.getByRole("list", { name: "Products list" });
      await expect(list.locator("li")).toHaveCount(3);
      await expect(list.locator("li", { hasText: `Flt Low ${u}` })).toContainText("1 pcs");
      await list.locator("li", { hasText: `Flt Plenty ${u}` }).getByRole("link", { name: /^Edit / }).click();
      await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
    } finally {
      await p.end();
    }
  });
});

test.describe("bills and customers", () => {
  test("quick date chips, a total for what is shown, plain 'Missing numbers'", async ({ page }) => {
    const u = uniq();
    const p = pool();
    try {
      const a = await item(p, `Bills Chip ${u}`, { price: 700 });
      await login(page);
      await billItem(page, a.sku, null);
      await page.goto("/bills");
      await expect(page.getByRole("link", { name: "Missing numbers" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Void numbers" })).toHaveCount(0);
      await page.getByRole("navigation", { name: "Quick dates" }).getByRole("link", { name: "Today" }).click();
      await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
      const total = page.getByTestId("bills-total");
      await expect(total).toContainText(/\d[\d,]* bills? · ₹[\d,]+\.\d\d paid/);
      // The total is the sum of today's paid bills, not just this page
      const sum = await p.query<{ n: number; s: string }>(
        `select count(*)::int as n, coalesce(sum(grand_total) filter (where status = 'paid'), 0)::text as s from invoices where (invoice_date at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`,
      );
      await expect(total).toContainText(`${sum.rows[0].n.toLocaleString("en-IN")} bill`);
      await expect(total).toContainText(`₹${Number(sum.rows[0].s).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`);
      // Pressing the chip again clears it
      await page.getByRole("navigation", { name: "Quick dates" }).getByRole("link", { name: "Today" }).click();
      await expect(page).toHaveURL(/\/bills$/);
    } finally {
      await p.end();
    }
  });

  test("customers not seen for a while, with a WhatsApp hello", async ({ page }) => {
    const u = uniq();
    const phoneAway = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    const phoneNew = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    const p = pool();
    try {
      const a = await p.query<{ id: string }>(`insert into customers (phone, name) values ($1, $2) returning id`, [phoneAway, `Away ${u}`]);
      const b = await p.query<{ id: string }>(`insert into customers (phone, name) values ($1, $2) returning id`, [phoneNew, `Recent ${u}`]);
      // Away: last paid bill 70 days ago. Recent: yesterday. Both need at least one bill.
      for (const [cust, days] of [[a.rows[0].id, 70], [b.rows[0].id, 1]] as const) {
        await p.query(
          `insert into invoices (invoice_no, customer_id, subtotal, grand_total, payment_mode, share_token, invoice_date, status)
           values ($1, $2, 100, 100, 'cash', $3, now() - make_interval(days => $4), 'paid')`,
          [`UX-${u}-${days}`, cust, `${u}${days}`.padEnd(64, "0"), days],
        );
      }
      await login(page);
      await page.goto(`/customers?q=${u}`);
      await expect(page.getByText(`Away ${u}`)).toBeVisible();
      await expect(page.getByText(`Recent ${u}`)).toBeVisible();
      await page.getByRole("navigation", { name: "Customer filter" }).getByRole("link", { name: "Not seen in 60 days" }).click();
      await expect(page).toHaveURL(/away=60/);
      await expect(page.getByText(`Away ${u}`)).toBeVisible();
      await expect(page.getByText(`Recent ${u}`)).toHaveCount(0);
      const hello = page.getByRole("link", { name: `WhatsApp Away ${u}` });
      const href = (await hello.getAttribute("href"))!;
      expect(decodeURIComponent(href)).toContain(`91${phoneAway}`);
      expect(decodeURIComponent(href)).toContain(`Hi Away ${u}, we miss you at`);
      await page.getByRole("navigation", { name: "Customer filter" }).getByRole("link", { name: "Not seen in 90 days" }).click();
      await expect(page.getByText(`Away ${u}`)).toHaveCount(0); // 70 days is within 90
    } finally {
      await p.end();
    }
  });
});

test.describe("New Bill", () => {
  test("recently sold items are one tap, and Log out asks first", async ({ page }) => {
    const u = uniq();
    const p = pool();
    try {
      // Four items, each sold a few times: they become the tiles
      const items = [];
      for (let i = 0; i < 4; i++) items.push(await item(p, `Tile ${u} ${i}`, { price: 111 + i, stock: 99 }));
      const inv = await p.query<{ id: string }>(
        `insert into invoices (invoice_no, subtotal, grand_total, payment_mode, share_token, status)
         values ($1, 1, 1, 'cash', $2, 'paid') returning id`,
        [`TILE-${u}`, `${u}`.padEnd(64, "1")],
      );
      for (const [i, it] of items.entries()) {
        await p.query(
          `insert into invoice_items (invoice_id, variant_id, item_name, qty, rate, line_total) values ($1, $2, $3, $4, 100, 100)`,
          [inv.rows[0].id, it.id, `Tile ${u} ${i}`, 5000 + i], // far above anything else sold in the last 30 days
        );
      }
      await login(page);
      await page.goto("/");
      const quick = page.getByRole("region", { name: "Quick add" });
      await expect(quick).toBeVisible();
      await expect(quick).toContainText(`Tile ${u} 3`);
      await quick.getByRole("button", { name: new RegExp(`Tile ${u} 3`) }).click();
      await expect(page.getByLabel("Items in this bill").locator("li")).toContainText(`Tile ${u} 3`);
      await expect(page.getByRole("region", { name: "Quick add" })).toHaveCount(0); // the bill has an item now

      // Logging out asks first; "Cancel" keeps you in
      page.once("dialog", (d) => void d.dismiss());
      await page.getByRole("button", { name: "Log out" }).filter({ visible: true }).first().click();
      await expect(page).toHaveURL(/localhost:\d+\/$/);
      await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
      // The scan sound button can be turned off and keeps its state
      await page.getByRole("button", { name: "Turn the scan sound off" }).click();
      await expect(page.getByRole("button", { name: "Turn the scan sound on" })).toBeVisible();
      await page.getByRole("button", { name: "Turn the scan sound on" }).click();
    } finally {
      await p.end();
    }
  });
});
