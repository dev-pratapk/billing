import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Paging, label picker, not-found pages (ADR 0009).
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function totalFrom(page: Page, noun: string) {
  const summary = page.getByText(new RegExp(`^Showing \\d+–\\d+ of [\\d,]+ ${noun.replace(/s$/, "")}s?$`));
  await expect(summary).toBeVisible();
  return Number((await summary.innerText()).match(/of ([\d,]+)/)![1].replace(/,/g, ""));
}

test.describe("lists are paged", () => {
  test("bills: 50 a page, Next keeps the filters", async ({ page }) => {
    await login(page);
    await page.goto("/bills?status=paid");
    const total = await totalFrom(page, "bills");
    await expect(page.locator("ul.divide-y > li")).toHaveCount(Math.min(50, total));
    if (total <= 50) return;
    const next = page.getByRole("link", { name: "Next" });
    await expect(next).toHaveAttribute("href", /status=paid/);
    await next.click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByText(/^Showing 51–/)).toBeVisible();
  });

  test("customers: 50 a page", async ({ page }) => {
    await login(page);
    await page.goto("/customers");
    const total = await totalFrom(page, "customers");
    await expect(page.locator("ul.divide-y > li")).toHaveCount(Math.min(50, total));
  });

  test("a new product is at the top of the list; A–Z sort is kept in the URL", async ({ page }) => {
    const name = `Top ${uniq()}`;
    await login(page);
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(name);
    const card = page.locator("section.space-y-4 > div.rounded-xl").first();
    await card.getByLabel("Colour").fill("Red");
    await card.getByLabel(/Selling price/).fill("100");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByRole("main").locator("ul.grid > li").first()).toContainText(name);
    await page.getByLabel("Sort products").selectOption({ label: "Name A–Z" });
    await expect(page).toHaveURL(/sort=name/);
  });
});

test.describe("label picker", () => {
  test("a product's Print labels link picks one label per piece; picks stay through a search", async ({ page }) => {
    const name = `Lbl link ${uniq()}`;
    await login(page);
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(name);
    const form = page.locator("section.space-y-4 > div.rounded-xl").first();
    await form.getByLabel("Colour").fill("Gold");
    await form.getByLabel(/Selling price/).fill("850");
    await form.getByLabel("Opening stock").fill("3");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);

    await page.locator("ul.grid > li", { hasText: name }).getByRole("link", { name }).click();
    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
    await page.getByRole("link", { name: "Print labels" }).click();
    await expect(page).toHaveURL(/\/products\/labels\?product=/);
    await expect(page.getByRole("heading", { name: "Picked (1)" })).toBeVisible();
    await expect(page.getByText("3 labels · 1 sheet")).toBeVisible();

    // Searching for something else keeps what was picked
    await page.getByLabel("Find an item").fill("no-such-item-xyz");
    await expect(page.getByText("No items match.")).toBeVisible();
    await expect(page.getByText("3 labels · 1 sheet")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Picked (1)" })).toBeVisible();
  });
});

test.describe("not found and wrong links", () => {
  test("an unknown bill shows a friendly page with ways back", async ({ page }) => {
    await login(page);
    await page.goto("/bills/00000000-0000-0000-0000-000000000000");
    await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Bills" })).toBeVisible();
  });

  test("an unknown address shows Page not found", async ({ page }) => {
    const res = await page.goto("/no-such-page-here");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});
