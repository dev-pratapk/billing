import { expect, test } from "@playwright/test";
import { login, OWNER, logOut, openNav } from "./helpers";

test("logged-out visitors are sent to /login", async ({ page }) => {
  await page.goto("/products");
  await expect(page).toHaveURL(/\/login$/);
});

test("wrong password shows an error", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", OWNER.email);
  await page.fill("#password", "definitely-wrong");
  await page.click("button[type=submit]");
  await expect(page.locator("form [role=alert]")).toHaveText("Wrong email or password.");
});

test("owner can log in, move between pages and log out", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await login(page);
  // Phones: what is not on the bottom bar is in the More sheet
  for (const name of ["Products", "Bills", "Customers", "Dashboard", "Stock", "Settings", "New Bill"]) {
    await openNav(page, name);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    // On a phone the layout viewport grows with the page, so compare with the screen the person sees
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > Math.round(window.visualViewport?.width ?? innerWidth) + 1);
    expect(overflow, `no horizontal scroll on ${name}`).toBe(false);
  }

  await logOut(page); // "Log out?" asks first
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});

test("public sign-up is disabled", async ({ request, baseURL }) => {
  const res = await request.post("/api/auth/sign-up/email", {
    headers: { origin: baseURL! },
    data: { email: "intruder@example.com", password: "12345678", name: "x" },
  });
  expect(res.ok()).toBe(false);
});

test("PWA manifest is served", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.short_name).toBe("VGR Billing");
});
