import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// PLAN.md section 9, Phase 1 "done when": add a saree with 3 colours, print its labels,
// and the stock shows correctly.
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test("Phase 1 acceptance: saree with 3 colours, labels, stock", async ({ page }) => {
  const name = `Saree ${uniq()}`;
  await login(page);

  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Category").selectOption({ label: "Saree" });
  const colours = [
    { color: "Red", stock: "3" },
    { color: "Green", stock: "2" },
    { color: "Blue", stock: "5" },
  ];
  for (let i = 0; i < colours.length; i++) {
    if (i > 0) await page.getByRole("button", { name: "Add another size or colour" }).click();
    const card = page.locator("section.space-y-4 > div.rounded-xl").nth(i);
    await card.getByLabel("Colour").fill(colours[i].color);
    await card.getByLabel(/Selling price/).fill("1200");
    await card.getByLabel("Opening stock").fill(colours[i].stock);
  }
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);

  // Stock is correct on the list: 3 + 2 + 5
  const card = page.locator("ul.grid > li", { hasText: name });
  await expect(card).toContainText("10");
  await expect(card).toContainText("3 size/colour");

  // Labels: one per colour, 2 copies of each, and each barcode is that colour's SKU
  const skus = await card.locator("p.font-mono").allInnerTexts();
  expect(skus).toHaveLength(3);
  await page.goto("/products/labels");
  for (const sku of skus) {
    await page.getByLabel("Find an item").fill(sku);
    await page.getByLabel(`Number of labels for ${sku}`).fill("2");
  }
  await page.getByLabel("Find an item").fill(name);
  await expect(page.getByText("6 labels · 1 sheet")).toBeVisible();
  const printed = await page.locator(".lbl-print-area svg[data-sku]").evaluateAll((els) =>
    els.map((e) => e.getAttribute("data-sku")),
  );
  expect(printed.sort()).toEqual([...skus, ...skus].sort());

  // Stock is still right after printing (printing changes nothing)
  await page.goto("/products");
  await expect(page.locator("ul.grid > li", { hasText: name })).toContainText("10");
});
