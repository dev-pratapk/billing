import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

// Phase 8 product setup: import, sizes × colours, maker's barcode, copy, photo.
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
// 1×1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const form = (page: Page) => page.locator("section.space-y-4 > div.rounded-xl");

test.describe("product setup", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "product data is shared; test once");
  });

  test("import from CSV: preview with reasons, then the good products are saved", async ({ page }) => {
    const u = uniq();
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      await login(page);
      // One product that already exists
      await pool.query(`insert into products (name) values ($1)`, [`Existing ${u}`]);
      const csv = [
        "Product name*,Category,Colour,Size,Selling price*,MRP,Opening stock,Barcode",
        `Imp Saree ${u},Imported Cat ${u},Maroon,,4500,5200,4,`,
        `Imp Saree ${u},Imported Cat ${u},Green,,4500,5200,3,`,
        `Imp Kurti ${u},Kurti,Yellow,M,"₹1,200",,2,IMP${u}`,
        `Bad Price ${u},,Red,,abc,,1,`,
        `Existing ${u},,Red,,100,,1,`,
      ].join("\n");
      await page.goto("/products/import");
      await page.waitForLoadState("networkidle"); // the page must be ready to read the file
      await page.getByLabel("Products file").setInputFiles({ name: "stock.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
      await expect(page.getByText("stock.csv")).toBeVisible();
      const check = page.getByRole("region", { name: "Check before import" });
      await expect(check).toContainText("2 ready");
      await expect(check).toContainText("2 with problems");
      await expect(check).toContainText('Row 5: selling price "abc" is not a number');
      await expect(check).toContainText("already exists");
      await page.getByRole("button", { name: "Import 2 products" }).click();
      await expect(page.getByText("2 products imported (3 sizes/colours)")).toBeVisible();
      await expect(page.getByText(`Not imported (fix and import again): Bad Price ${u}, Existing ${u}`)).toBeVisible();

      const r = await pool.query<{ name: string; cat: string | null; stock: number; barcode: string }>(
        `select p.name, c.name as cat, sum(v.stock_qty)::int as stock, max(v.barcode) as barcode
           from products p left join categories c on c.id = p.category_id join product_variants v on v.product_id = p.id
          where p.name like $1 group by p.name, c.name order by p.name`,
        [`Imp % ${u}`],
      );
      expect(r.rows).toEqual([
        { name: `Imp Kurti ${u}`, cat: "Kurti", stock: 2, barcode: `IMP${u}` },
        expect.objectContaining({ name: `Imp Saree ${u}`, cat: `Imported Cat ${u}`, stock: 7 }),
      ]);
    } finally {
      await pool.end();
    }
  });

  test("import from an Excel (.xlsx) file, even with a title row above the headers", async ({ page }) => {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      // The fixture's product name is fixed: make room for it if an earlier run imported it
      await pool.query(`update products set name = name || ' old ' || id where name = 'XLSX Silk Saree'`);
      await login(page);
      await page.goto("/products/import");
      await page.waitForLoadState("networkidle");
      await page.getByLabel("Products file").setInputFiles("e2e/fixtures/products.xlsx");
      const check = page.getByRole("region", { name: "Check before import" });
      await expect(check).toContainText("1 ready");
      await expect(check).toContainText("XLSX Silk Saree");
      await expect(check).toContainText("2 size/colour · 3 pcs · rows 3, 4");
      await page.getByRole("button", { name: "Import 1 product" }).click();
      await expect(page.getByText("1 product imported (2 sizes/colours)")).toBeVisible();
      const r = await pool.query<{ price: string }>(
        `select v.selling_price as price from product_variants v join products p on p.id = v.product_id
          where p.name = 'XLSX Silk Saree' and v.color = 'Gold'`,
      );
      expect(r.rows[0].price).toBe("3500.50");
    } finally {
      await pool.end();
    }
  });

  test("sizes × colours in one go, a maker's barcode billing can scan, copy and photo", async ({ page }) => {
    const u = uniq();
    const code = `MK${u}`.toUpperCase();
    await login(page);
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(`Grid Kurti ${u}`);
    await page.getByRole("button", { name: "Add many sizes and colours at once" }).click();
    await page.getByLabel("Colours (comma between)").fill("Red, Blue");
    await page.getByLabel("Sizes (comma between)").fill("S, M");
    await page.getByLabel("Selling price ₹ *").last().fill("500");
    await page.getByLabel("Opening stock (each)").fill("2");
    await page.getByRole("button", { name: "Add 4 rows" }).click();
    await expect(form(page)).toHaveCount(4);
    // The first row gets a maker's barcode; a scanner's Enter must not submit the form
    await form(page).first().getByLabel("Barcode on the item (optional)").fill(code);
    await form(page).first().getByLabel("Barcode on the item (optional)").press("Enter");
    await expect(page).toHaveURL(/\/products\/new/);
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);
    const card = page.locator("ul.grid > li", { hasText: `Grid Kurti ${u}` });
    await expect(card).toContainText("4 size/colour");
    await expect(card).toContainText("8");

    // Billing finds the item by the maker's barcode
    await page.goto("/");
    await page.getByLabel("Scan barcode").fill(code);
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Items in this bill").locator("li")).toContainText(`Grid Kurti ${u}`);

    // The same barcode on another item is refused
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(`Clash ${u}`);
    await form(page).first().getByLabel(/Selling price/).fill("10");
    await form(page).first().getByLabel("Barcode on the item (optional)").fill(code);
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.locator("form [role=alert]")).toHaveText(`Barcode ${code} is already used by another item`);

    // Copy the product
    await page.goto("/products");
    await page.locator("ul.grid > li", { hasText: `Grid Kurti ${u}` }).getByRole("link", { name: "Edit" }).click();
    await page.getByRole("link", { name: "Copy" }).click();
    await expect(page.getByLabel("Name")).toHaveValue(`Grid Kurti ${u} (copy)`);
    await expect(form(page)).toHaveCount(4);
    await expect(form(page).first().getByLabel("Barcode on the item (optional)")).toHaveValue("");
    await page.getByLabel("Name").fill(`Grid Kurti ${u} Lot 2`);
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.locator("ul.grid > li", { hasText: `Grid Kurti ${u} Lot 2` })).toContainText("4 size/colour");

    // Photo
    await page.locator("ul.grid > li", { hasText: `Grid Kurti ${u} Lot 2` }).getByRole("link", { name: "Edit" }).click();
    await page.getByLabel("Product photo file").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByText("Photo saved")).toBeVisible();
    await expect(page.getByRole("img", { name: "Product photo" })).toBeVisible();
    await page.goto("/products");
    await expect(page.locator("ul.grid > li", { hasText: `Grid Kurti ${u} Lot 2` }).locator("img")).toBeVisible();
  });
});
