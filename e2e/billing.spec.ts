import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Creates a product with the given colours through the UI. Returns SKU by colour name. */
async function createProduct(page: Page, name: string, rows: { color: string; price: string; stock: string }[]) {
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  for (let i = 0; i < rows.length; i++) {
    if (i > 0) await page.getByRole("button", { name: "Add another size or colour" }).click();
    const card = page.locator("section.space-y-4 > div.rounded-xl").nth(i);
    await card.getByLabel("Colour").fill(rows[i].color);
    await card.getByLabel(/Selling price/).fill(rows[i].price);
    await card.getByLabel("Opening stock").fill(rows[i].stock);
  }
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  const card = page.locator("ul.grid > li", { hasText: name });
  const skus: Record<string, string> = {};
  for (const r of rows) {
    skus[r.color] = (await card.locator("ul li", { hasText: r.color }).first().locator("p.font-mono").innerText()).trim();
  }
  return skus;
}

const totals = (page: Page) => page.getByLabel("Totals");
const money = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function scan(page: Page, code: string) {
  await page.getByLabel("Scan barcode").fill(code);
  await page.keyboard.press("Enter");
}

test.describe("P2-02..P2-05 billing", () => {
  test("scan three items, discounts, payment, save: stock down and totals exact", async ({ page }) => {
    const name = `Bill ${uniq()}`;
    await login(page);
    const sku = await createProduct(page, name, [
      { color: "Red", price: "1000", stock: "5" },
      { color: "Green", price: "500", stock: "5" },
    ]);

    await page.goto("/");
    await scan(page, sku.Red);
    await scan(page, sku.Red); // same item again: qty 2
    await scan(page, sku.Green);

    // Wait until the cart has settled (each scan is a server call): Red 2 × 1000 + Green 500
    await expect(totals(page)).toContainText(money(2500));

    // Item discount ₹100 on the Red line; bill discount 10%
    const redDiscount = page.getByLabel(/Discount for .*Red/);
    await redDiscount.fill("100");
    await expect(redDiscount).toHaveValue("100");
    await page.getByRole("group", { name: "Discount type" }).last().getByRole("button", { name: "%" }).click();
    await page.getByLabel("Bill discount value").fill("10");
    await page.getByRole("button", { name: "upi", exact: true }).click();

    // Red 2 × 1000 − 100 = 1900; Green 500; subtotal 2400; bill 10% = 240; grand 2160
    await expect(totals(page)).toContainText("Subtotal");
    await expect(totals(page)).toContainText(money(2400));
    await expect(totals(page)).toContainText(money(2160));
    await expect(totals(page)).toContainText("You saved");
    await expect(totals(page)).toContainText(money(340));

    await page.getByRole("button", { name: /Save bill/ }).click();
    await expect(page.getByText("Bill saved")).toBeVisible();
    await expect(page.getByText(/^VGR-\d{4,}$/)).toBeVisible();
    await expect(page.getByText(money(2160), { exact: true })).toBeVisible();
    // Phase 3: the PDF is stored once the bill is saved, so download and print are ready
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Print A4" })).toBeEnabled();

    // Stock: Red 5 − 2 = 3, Green 5 − 1 = 4
    await page.goto("/products");
    const card = page.locator("ul.grid > li", { hasText: name });
    await expect(card.locator("li", { hasText: "Red" })).toContainText("3 pcs");
    await expect(card.locator("li", { hasText: "Green" })).toContainText("4 pcs");
  });

  test("walk-in with a custom item; a bad code offers Add product", async ({ page }) => {
    await login(page);
    await page.goto("/");
    await scan(page, "NOPE-000");
    const miss = page.getByRole("search", { name: "Scan an item" }).getByRole("alert");
    await expect(miss).toContainText("No item has the code NOPE-000");
    await expect(page.getByRole("link", { name: "Add product?" })).toBeVisible();

    await page.getByRole("button", { name: "Custom item" }).click();
    await page.getByLabel("Custom item name").fill("Gift hamper");
    await page.getByLabel("Rate ₹").fill("250");
    await page.getByRole("button", { name: "One more" }).click();
    await page.getByLabel("Walk-in").check();
    await expect(page.getByLabel("Customer phone")).toBeDisabled();
    await expect(totals(page)).toContainText(money(500));
    await page.getByRole("button", { name: /Save bill/ }).click();
    await expect(page.getByText("Bill saved")).toBeVisible();
    await page.getByRole("button", { name: "New Bill" }).click();
    await expect(page.getByText("Scan an item, or search for one above.")).toBeVisible();
  });

  test("a new phone number saves the customer; the same number shows the history next time", async ({ page }) => {
    const name = `Cust ${uniq()}`;
    const phone = `9${Math.floor(100000000 + Math.random() * 899999999)}`;
    await login(page);
    const { Pink: sku } = await createProduct(page, name, [{ color: "Pink", price: "120", stock: "9" }]);

    await page.goto("/");
    await scan(page, sku);
    await page.getByLabel("Customer phone").fill(`+91 ${phone}`);
    await expect(page.getByText("New customer. Add their name.")).toBeVisible();
    await page.getByLabel("Customer name").fill("Priya Test");
    await page.getByRole("button", { name: /Save bill/ }).click();
    await expect(page.getByText("Bill saved")).toBeVisible();

    await page.getByRole("button", { name: "New Bill" }).click();
    await scan(page, sku);
    await page.getByLabel("Customer phone").fill(phone);
    // Dev server compiles each server action on first use, so allow a little longer here.
    await expect(page.getByText(/1 earlier bill · spent/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByLabel("Customer name")).toHaveValue("Priya Test", { timeout: 15_000 });
  });

  test("going below zero warns on the success screen, round-off is shown", async ({ page }) => {
    const name = `Neg ${uniq()}`;
    await login(page);
    const { Black: sku } = await createProduct(page, name, [{ color: "Black", price: "1050.50", stock: "0" }]);

    await page.goto("/");
    await scan(page, sku);
    await expect(totals(page)).toContainText("Round off");
    await expect(totals(page)).toContainText("+ ₹0.50");
    await page.getByRole("button", { name: /Save bill/ }).click();
    await expect(page.getByRole("status")).toContainText("below zero in stock");
    await expect(page.getByRole("status")).toContainText("-1 pcs");
    await expect(page.getByText(money(1051), { exact: true })).toBeVisible();
  });

  test("a bill with a bad discount is not saved and says what is wrong", async ({ page }) => {
    const name = `Bad ${uniq()}`;
    await login(page);
    const { Blue: sku } = await createProduct(page, name, [{ color: "Blue", price: "300", stock: "2" }]);
    await page.goto("/");
    await scan(page, sku);
    await page.getByLabel(/Discount for/).fill("12.345");
    await expect(totals(page)).toContainText("Discount on");
    await expect(page.getByRole("button", { name: /Save bill/ })).toBeDisabled();
  });

  test("keyboard shortcuts, quantity buttons and removing a line", async ({ page }) => {
    const name = `Keys ${uniq()}`;
    await login(page);
    const { Ivory: sku } = await createProduct(page, name, [{ color: "Ivory", price: "200", stock: "4" }]);

    await page.goto("/");
    await page.getByLabel("Search items").click();
    await page.keyboard.press("F2");
    await expect(page.getByLabel("Scan barcode")).toBeFocused();
    await page.keyboard.press("F4");
    await expect(page.getByLabel("Customer phone")).toBeFocused();

    await page.keyboard.press("F2");
    await scan(page, sku);
    await page.getByLabel("One more").click();
    await expect(page.getByLabel("Items in this bill").getByText("2", { exact: true })).toBeVisible();
    await expect(totals(page)).toContainText(money(400));
    await page.getByLabel("One less").click();
    await expect(totals(page)).toContainText(money(200));
    // rate can be edited on the bill
    await page.getByLabel("Rate ₹").first().fill("250");
    await expect(totals(page)).toContainText(money(250));
    await page.getByLabel("Rate ₹").first().fill("200");
    await expect(totals(page)).toContainText(money(200));

    // F8 with a bill ready saves it (UPI not needed: cash is the default)
    await page.keyboard.press("F8");
    await expect(page.getByText("Bill saved")).toBeVisible();
    await page.getByRole("button", { name: "New Bill" }).click();

    // Remove a line
    await scan(page, sku);
    await page.getByRole("button", { name: new RegExp(`Remove ${name}`) }).click();
    await expect(page.getByText("Scan an item, or search for one above.")).toBeVisible();

    // Escape clears a bill with items, after confirming (wait for the scan to land first)
    await scan(page, sku);
    await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
    page.once("dialog", (d) => d.accept());
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Escape");
    await expect(page.getByText("Scan an item, or search for one above.")).toBeVisible();
  });
});
