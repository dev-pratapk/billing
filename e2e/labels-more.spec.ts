import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// Phase 8 labels: print right after stock in, more sizes (remembered), Download PDF.
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const pages = (pdf: string) => (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;

test("stock in offers its labels; label size is remembered; Download PDF matches the size", async ({ page }) => {
  const name = `Lbl more ${uniq()}`;
  await login(page);
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  const card = page.locator("section.space-y-4 > div.rounded-xl").first();
  await card.getByLabel("Colour").fill("Teal");
  await card.getByLabel(/Selling price/).fill("750");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  const sku = (await page.locator("ul.grid > li", { hasText: name }).locator("p.font-mono").first().innerText()).trim();

  // Stock in 3 → "Print 3 labels"
  await page.goto("/products/stock");
  await page.getByLabel("Scan or search").fill(sku);
  await page.keyboard.press("Enter");
  await expect(page.locator("p.text-lg", { hasText: name })).toBeVisible();
  await page.getByLabel("Quantity").fill("3");
  await page.getByLabel("Note").fill("Supplier Ravi");
  await page.getByRole("button", { name: "Save stock change" }).click();
  await page.getByRole("link", { name: "Print 3 labels" }).click();
  await expect(page).toHaveURL(/\/products\/labels\?variant=.+&qty=3/);
  await expect(page.getByText("3 labels · 1 sheet")).toBeVisible();

  // A4 PDF: one page with barcode images
  const [a4] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  const a4pdf = readFileSync((await a4.path())!).toString("latin1");
  expect(pages(a4pdf)).toBe(1);
  expect(a4pdf).toContain("/Subtype /Image");

  // Thermal 50 × 25: one label per page, remembered after a reload
  await page.getByLabel("Label size").selectOption({ label: "Thermal roll · 50 × 25 mm" });
  await expect(page.getByText("3 labels · 3 pages")).toBeVisible();
  const [roll] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  expect(pages(readFileSync((await roll.path())!).toString("latin1"))).toBe(3);
  await page.reload();
  await expect(page.getByLabel("Label size")).toHaveValue("roll-50x25");
  // Two-across roll: 3 labels need 2 pages
  await page.getByLabel("Label size").selectOption({ label: "Thermal roll · 2 across, 38 × 25 mm" });
  await expect(page.getByText("3 labels · 2 pages")).toBeVisible();
});
