import { expect, test } from "@playwright/test";
import { login, confirmBox } from "./helpers";

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test.describe("P1-01 categories manager", () => {
  test("add, rename, and refuse duplicates", async ({ page }) => {
    const name = `Cat ${uniq()}`;
    await login(page);
    await page.goto("/settings?tab=categories");

    await page.getByLabel("New category name").fill(name);
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();

    await page.getByLabel("New category name").fill(name);
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("That name is already in use.")).toBeVisible();

    await page.getByRole("button", { name: `Rename ${name}` }).click();
    await page.getByLabel(`New name for ${name}`).fill(`${name} R`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(`${name} R`, { exact: true })).toBeVisible();

    // An unused category can be deleted
    await page.getByRole("button", { name: `Delete ${name} R` }).click();
    await confirmBox(page, "Delete");
    await expect(page.getByText(`${name} R`, { exact: true })).toHaveCount(0);
  });

  test("a category used by a product cannot be deleted", async ({ page }) => {
    const cat = `Used ${uniq()}`;
    await login(page);
    await page.goto("/settings?tab=categories");
    await page.getByLabel("New category name").fill(cat);
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText(cat, { exact: true })).toBeVisible();

    // A product in that category
    await page.goto("/products/new");
    await page.getByLabel("Name").fill(`In ${cat}`);
    await page.getByLabel("Category").selectOption({ label: cat });
    await page.getByLabel("Colour").fill("Plain");
    await page.getByLabel(/Selling price/).fill("100");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/products$/);

    await page.goto("/settings?tab=categories");
    await page.getByRole("button", { name: `Delete ${cat}` }).click();
    await confirmBox(page, "Delete");
    await expect(page.getByText("1 product uses this category")).toBeVisible();
    await expect(page.getByText(cat, { exact: true })).toBeVisible();
  });
});
