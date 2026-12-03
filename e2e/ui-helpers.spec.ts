import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// Counter helpers and navigation added after the product review.
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test("cash received shows the change to give back, or how much is short", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Custom item" }).click();
  await page.getByLabel(/Rate/).first().fill("650");
  await page.getByLabel("Walk-in").check();
  await page.getByLabel("Cash received (optional)").fill("1000");
  await expect(page.getByText("Give back ₹350.00")).toBeVisible();
  await page.getByLabel("Cash received (optional)").fill("500");
  await expect(page.getByText("Short by ₹150.00")).toBeVisible();
  // Only for cash
  await page.getByRole("button", { name: "UPI" }).click();
  await expect(page.getByLabel("Cash received (optional)")).toHaveCount(0);
});

test("a product card links to its labels; stock and settings pages help find things", async ({ page }) => {
  const name = `Card ${uniq()}`;
  await login(page);
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  const card = page.locator("section.space-y-4 > div.rounded-xl").first();
  await card.getByLabel("Colour").fill("Red");
  await card.getByLabel(/Selling price/).fill("300");
  await card.getByLabel(/MRP/).fill("400");
  await card.getByLabel("Opening stock").fill("1");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);

  await page.locator("ul.grid > li", { hasText: name }).getByRole("link", { name: "Labels" }).click();
  await expect(page).toHaveURL(/\/products\/labels\?product=/);
  await expect(page.getByText("1 label · 1 sheet")).toBeVisible();
  await expect(page.locator(".lbl .mrp").first()).toHaveText("MRP ₹400.00");

  await page.goto("/products/stock");
  await expect(page.getByRole("heading", { name: "Low stock now" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Recent stock changes" })).toContainText(name);

  await page.goto("/settings");
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Categories" }).click();
  await expect(page).toHaveURL(/tab=categories$/);
});
