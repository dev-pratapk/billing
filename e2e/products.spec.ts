import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// Each run uses unique names so repeated runs never clash.
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function addVariant(page: import("@playwright/test").Page, row: number, f: {
  color: string;
  size?: string;
  price: string;
  stock?: string;
}) {
  const card = page.locator("section.space-y-4 > div.rounded-xl").nth(row);
  await card.getByLabel("Colour").fill(f.color);
  if (f.size) await card.getByLabel("Size (optional)").fill(f.size);
  await card.getByLabel(/Selling price/).fill(f.price);
  if (f.stock) await card.getByLabel("Opening stock").fill(f.stock);
}

test.describe("P1-02 add product with variants", () => {
  test("saves a saree with three colours and shows its stock", async ({ page }) => {
    const name = `Kanchi Test ${uniq()}`;
    await login(page);
    await page.goto("/products/new");

    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Category").selectOption({ label: "Saree" });

    await addVariant(page, 0, { color: "Red", price: "1200", stock: "3" });
    await page.getByRole("button", { name: "Add another size or colour" }).click();
    await addVariant(page, 1, { color: "Green", price: "1200", stock: "0" });
    await page.getByRole("button", { name: "Add another size or colour" }).click();
    await addVariant(page, 2, { color: "Blue", price: "1250", stock: "5" });

    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);

    const card = page.locator("ul.grid > li", { hasText: name });
    await expect(card).toBeVisible();
    await expect(card).toContainText("8"); // 3 + 0 + 5 in stock
    await expect(card).toContainText("3 size/colour");
    await expect(card).toContainText("Red");
    await expect(card).toContainText("Blue");
    await expect(card.locator("p.font-mono").first()).toHaveText(/^VGR\d{6}$/);
  });

  test("two rows with the same size and colour are refused", async ({ page }) => {
    await login(page);
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(`Dup ${uniq()}`);
    await addVariant(page, 0, { color: "Red", price: "100" });
    await page.getByRole("button", { name: "Add another size or colour" }).click();
    await addVariant(page, 1, { color: " red ", price: "100" });
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.locator("form [role=alert]")).toHaveText("Two rows have the same size and colour");
    await expect(page).toHaveURL(/\/products\/new$/);
  });

  test("a bad price is refused with a plain message", async ({ page }) => {
    await login(page);
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(`Price ${uniq()}`);
    await addVariant(page, 0, { color: "Red", price: "12.345" });
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.locator("form [role=alert]")).toHaveText("Selling price must be a number like 1200 or 1200.50");
  });
});

test.describe("P1-03 product list", () => {
  test("search finds a product by name and by its barcode", async ({ page }) => {
    const name = `Searchable ${uniq()}`;
    await login(page);
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Category").selectOption({ label: "Scrunchie" });
    await addVariant(page, 0, { color: "Pink", size: "Free", price: "499", stock: "2" });
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);

    const card = page.locator("ul.grid > li", { hasText: name });
    const barcode = (await card.locator("p.font-mono").first().innerText()).trim();

    await page.getByLabel("Search products").fill(name.slice(0, 12));
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page.locator("ul.grid > li", { hasText: name })).toBeVisible();

    await page.getByLabel("Search products").fill(barcode);
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page.locator("ul.grid > li", { hasText: name })).toBeVisible();

    // Category filter: shown under its own category, hidden under another
    await page.goto("/products?category=");
    await page.getByLabel("Filter by category").selectOption({ label: "Scrunchie" });
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page.locator("ul.grid > li", { hasText: name })).toBeVisible();
    await page.getByLabel("Filter by category").selectOption({ label: "Saree" });
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page.locator("ul.grid > li", { hasText: name })).toHaveCount(0);

    await page.getByLabel("Search products").fill("no-such-thing-xyz");
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("No products match")).toBeVisible();
  });
});
