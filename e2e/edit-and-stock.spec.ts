import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function createProduct(page: Page, name: string, colours: { color: string; price: string; stock: string }[]) {
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  for (let i = 0; i < colours.length; i++) {
    if (i > 0) await page.getByRole("button", { name: "Add another size or colour" }).click();
    const card = page.locator("section.space-y-4 > div.rounded-xl").nth(i);
    await card.getByLabel("Colour").fill(colours[i].color);
    await card.getByLabel(/Selling price/).fill(colours[i].price);
    await card.getByLabel("Opening stock").fill(colours[i].stock);
  }
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);
}

test.describe("P1-04 edit product and variants", () => {
  test("change the price, add a colour, stop selling one", async ({ page }) => {
    const name = `Edit ${uniq()}`;
    await login(page);
    await createProduct(page, name, [
      { color: "Red", price: "1200", stock: "2" },
      { color: "Blue", price: "1200", stock: "1" },
    ]);

    await page.locator("ul.grid > li", { hasText: name }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name: "Edit product", level: 1 })).toBeVisible();

    await page.getByLabel("Name").fill(`${name} v2`);
    const cards = page.locator("section.space-y-4 > div.rounded-xl");
    await cards.nth(0).getByLabel(/Selling price/).fill("1300");
    await cards.nth(1).getByLabel("Selling", { exact: true }).uncheck();
    await page.getByRole("button", { name: "Add another size or colour" }).click();
    await cards.nth(2).getByLabel("Colour").fill("Green");
    await cards.nth(2).getByLabel(/Selling price/).fill("1250");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(/\/products$/);
    const card = page.locator("ul.grid > li", { hasText: `${name} v2` });
    await expect(card).toBeVisible();
    await expect(card).toContainText("₹1,300.00");
    await expect(card).toContainText("Green");
    await expect(card).toContainText("0 pcs"); // new colour starts at zero
    await expect(card).not.toContainText("Blue"); // no longer sold, so hidden from the list
  });

  test("the stock shown on the edit page cannot be typed in", async ({ page }) => {
    const name = `NoStockEdit ${uniq()}`;
    await login(page);
    await createProduct(page, name, [{ color: "Red", price: "100", stock: "4" }]);
    await page.locator("ul.grid > li", { hasText: name }).getByRole("link", { name }).click();
    await expect(page.getByText("In stock: 4 pcs")).toBeVisible();
    await expect(page.getByLabel("Opening stock")).toHaveCount(0);
  });
});

test.describe("P1-05 / P1-06 stock in and adjustments", () => {
  test("scan a barcode, add stock, record damage, refuse going below zero", async ({ page }) => {
    const name = `Stock ${uniq()}`;
    await login(page);
    await createProduct(page, name, [{ color: "Teal", price: "300", stock: "2" }]);

    const sku = (await page.locator("ul.grid > li", { hasText: name }).locator("p.font-mono").first().innerText()).trim();

    // Scanner: barcode + Enter selects the variant straight away
    await page.goto("/products/stock");
    await page.getByLabel("Scan or search").fill(sku);
    await page.keyboard.press("Enter");
    await expect(page.getByText("in stock now")).toBeVisible();
    await expect(page.locator("p.text-lg", { hasText: name })).toBeVisible(); // the picked item (lists below also name it)

    // Stock in: +4
    await page.getByLabel("Quantity").fill("4");
    await page.getByLabel("Note").fill("Supplier Ravi, bill 221");
    await page.getByRole("button", { name: "Save stock change" }).click();
    await expect(page.getByText(`${name}: stock is now 6`)).toBeVisible();

    // Damage: -1, found by name and picked from the list
    await page.getByLabel("Scan or search").fill(name);
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByRole("button", { name: new RegExp(name) }).click();
    await page.getByRole("button", { name: "Damaged / lost" }).click();
    await page.getByLabel("Quantity").fill("1");
    await page.getByLabel("Note").fill("Torn at the edge");
    await page.getByRole("button", { name: "Save stock change" }).click();
    await expect(page.getByText(`${name}: stock is now 5`)).toBeVisible();

    // Count correction that would go below zero is refused and nothing changes
    await page.getByLabel("Scan or search").fill(sku);
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Count correction" }).click();
    await page.getByRole("button", { name: "Found fewer than the system" }).click();
    await page.getByLabel("Quantity").fill("9");
    await page.getByLabel("Note").fill("Count 1 Dec");
    await page.getByRole("button", { name: "Save stock change" }).click();
    await expect(page.locator("form [role=alert]")).toContainText("Stock cannot go below zero");

    // The product list shows the final number
    await page.goto("/products");
    await expect(page.locator("ul.grid > li", { hasText: name })).toContainText("5 pcs");
  });
});
