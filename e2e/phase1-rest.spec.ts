import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function createProduct(page: Page, name: string, color: string, price: string, stock: string) {
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  const card = page.locator("section.space-y-4 > div.rounded-xl").first();
  await card.getByLabel("Colour").fill(color);
  await card.getByLabel(/Selling price/).fill(price);
  await card.getByLabel("Opening stock").fill(stock);
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  return page.locator("ul.grid > li", { hasText: name });
}

test.describe("P1-07 stock history", () => {
  test("shows every movement newest first with a running balance that matches stock", async ({ page }) => {
    const name = `Hist ${uniq()}`;
    await login(page);
    const card = await createProduct(page, name, "Teal", "300", "2");
    const sku = (await card.locator("p.font-mono").first().innerText()).trim();

    await page.goto("/products/stock");
    await page.getByLabel("Scan or search").fill(sku);
    await page.keyboard.press("Enter");
    await page.getByLabel("Quantity").fill("4");
    await page.getByLabel("Note").fill("Supplier Ravi, bill 221");
    await page.getByRole("button", { name: "Save stock change" }).click();
    await expect(page.getByText(`${name}: stock is now 6`)).toBeVisible();

    await page.goto("/products");
    await page.locator("ul.grid > li", { hasText: name }).getByRole("link", { name }).click();
    const history = page.locator("#history");
    await expect(history.getByText("Now: 6 pcs")).toBeVisible();
    await expect(history.getByText("History and stock do not match")).toHaveCount(0);

    const rows = history.locator("ul > li");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Stock in");
    await expect(rows.nth(0)).toContainText("Supplier Ravi, bill 221");
    await expect(rows.nth(0)).toContainText("+4");
    await expect(rows.nth(0)).toContainText("= 6");
    await expect(rows.nth(1)).toContainText("Opening stock");
    await expect(rows.nth(1)).toContainText("= 2");
  });
});

test.describe("P1-09 shop settings", () => {
  test("saves the low-stock default and normalises phone numbers", async ({ page }) => {
    await login(page);
    await page.goto("/settings");
    const low = page.getByLabel("Low-stock alert at (default)");
    const phone1 = page.getByLabel("Phone 1");
    const original = await low.inputValue();

    await low.fill("5");
    await phone1.fill("+91 97876 98830");
    await page.getByRole("button", { name: "Save shop details" }).click();
    await expect(page.getByText("Shop details saved")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Phone 1")).toHaveValue("9787698830");
    await expect(page.getByLabel("Low-stock alert at (default)")).toHaveValue("5");

    // put it back
    await page.getByLabel("Low-stock alert at (default)").fill(original);
    await page.getByRole("button", { name: "Save shop details" }).click();
    await expect(page.getByText("Shop details saved")).toBeVisible();
  });

  test("refuses a phone number that is not 10 digits", async ({ page }) => {
    await login(page);
    await page.goto("/settings");
    await page.getByLabel("Phone 2").fill("12345");
    await page.getByRole("button", { name: "Save shop details" }).click();
    await expect(page.locator("form [role=alert]")).toContainText("Phone 2");
  });
});

test.describe("P1-08 labels", () => {
  test("prints one barcode per label, and 66 labels make two A4 sheets", async ({ page }, info) => {
    const name = `Lbl ${uniq()}`;
    await login(page);
    const card = await createProduct(page, name, "Gold", "850", "0");
    const sku = (await card.locator("p.font-mono").first().innerText()).trim();

    await page.goto("/products/labels");
    await page.getByLabel("Find an item").fill(sku);
    await page.getByLabel(`Number of labels for ${sku}`).fill("3");
    await expect(page.getByText("3 labels · 1 sheet")).toBeVisible();

    const barcodes = page.locator(".lbl-print-area svg[data-sku]");
    await expect(barcodes).toHaveCount(3);
    await expect(barcodes.first()).toHaveAttribute("data-sku", sku);
    expect(await barcodes.first().locator("rect").count()).toBeGreaterThan(20); // bars were drawn

    await page.getByLabel(`Number of labels for ${sku}`).fill("66");
    await expect(page.getByText("66 labels · 2 sheets")).toBeVisible();

    if (info.project.name !== "desktop") return;
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pages).toBe(2);
  });
});
