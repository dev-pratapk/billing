import { expect, type Page } from "@playwright/test";

export const OWNER = {
  email: process.env.E2E_EMAIL ?? "owner@vgr.test",
  password: process.env.E2E_PASSWORD ?? "test-pass-123",
};

export async function login(page: Page) {
  await page.goto("/login");
  await page.fill("#email", OWNER.email);
  await page.fill("#password", OWNER.password);
  await page.click("button[type=submit]");
  await expect(page.getByRole("heading", { name: "New Bill" })).toBeVisible();
}

/** The visible nav: sidebar on desktop, bottom bar on mobile. */
export function nav(page: Page) {
  return page.locator("nav:visible").first();
}
