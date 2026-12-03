import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { login, nav } from "./helpers";

// P6-04 staff logins and roles (ADR 0013).
config({ path: ".env.local" });
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

test.describe.configure({ mode: "serial" });

const staff = { name: `Kavya ${uniq()}`, email: `kavya.${uniq()}@vgr.test`, password: "counter-pass-1" };

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
}

async function logout(page: Page) {
  await page.context().clearCookies();
}

test.describe("staff logins", () => {
  let pool: pg.Pool;
  let billId: string;

  test.beforeAll(async ({}, info) => {
    test.skip(info.project.name !== "desktop", "logins are shared data; test once");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    billId = (await pool.query<{ id: string }>(`select id from invoices where status = 'paid' order by invoice_date desc limit 1`)).rows[0].id;
  });
  test.afterAll(async () => {
    await pool?.query(`update settings set refund_permission = 'owner' where id = 1`);
    await pool?.end();
  });

  test("the owner adds a staff login; staff can bill but not open owner pages", async ({ page }) => {
    await login(page);
    await page.goto("/settings");
    await page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Staff logins" }).click();
    await page.getByLabel("Name", { exact: true }).fill(staff.name);
    await page.getByLabel("Email", { exact: true }).fill(staff.email);
    await page.getByLabel("Password", { exact: true }).fill(staff.password);
    await page.getByRole("button", { name: "Add staff login" }).click();
    await expect(page.getByRole("list", { name: "Logins" }).getByText(staff.email)).toBeVisible();
    await logout(page);

    await loginAs(page, staff.email, staff.password);
    await expect(page.getByRole("heading", { name: "New Bill" })).toBeVisible();
    await expect(nav(page).getByRole("link", { name: "Dashboard" })).toHaveCount(0);
    await expect(nav(page).getByRole("link", { name: "Settings" })).toHaveCount(0);
    await page.getByRole("button", { name: "Account menu" }).filter({ visible: true }).first().click();
    await expect(page.getByText(`${staff.name} · Staff`)).toBeVisible();
    await page.keyboard.press("Escape");

    for (const path of ["/dashboard", "/settings", "/settings/staff"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Only the owner can open this" })).toBeVisible();
    }
    expect((await page.request.get("/api/export/bills")).status()).toBe(403);
    expect((await page.request.get("/api/export/backup")).status()).toBe(403);
    expect((await page.request.delete("/api/settings/logo")).status()).toBe(403);

    // Bills: no Cancel; returns need the owner while the setting says "owner"
    await page.goto(`/bills/${billId}`);
    await expect(page.getByRole("heading", { name: "Bill actions" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel this bill" })).toHaveCount(0);
    await expect(page.getByText("Only the owner can record returns and exchanges.")).toBeVisible();
    await page.goto(`/bills/${billId}/exchange`);
    await expect(page.getByText("Only the owner can do exchanges. Ask the owner.")).toBeVisible();
  });

  test("with refunds set to anyone, staff see the return form", async ({ page }) => {
    await pool.query(`update settings set refund_permission = 'anyone' where id = 1`);
    await loginAs(page, staff.email, staff.password);
    await expect(page.getByRole("heading", { name: "New Bill" })).toBeVisible();
    await page.goto(`/bills/${billId}`);
    await expect(page.getByText("Only the owner can record returns and exchanges.")).toHaveCount(0);
    await pool.query(`update settings set refund_permission = 'owner' where id = 1`);
  });

  test("staff change their own password", async ({ page }) => {
    await loginAs(page, staff.email, staff.password);
    await expect(page.getByRole("heading", { name: "New Bill" })).toBeVisible();
    await page.goto("/account");
    await page.getByLabel("Current password").fill("wrong-password");
    await page.getByLabel("New password", { exact: true }).fill("counter-pass-2");
    await page.getByLabel("New password again").fill("counter-pass-2");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("The current password is wrong.")).toBeVisible();
    await page.getByLabel("Current password").fill(staff.password);
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed.")).toBeVisible();
    staff.password = "counter-pass-2";
    await logout(page);
    await loginAs(page, staff.email, staff.password);
    await expect(page.getByRole("heading", { name: "New Bill" })).toBeVisible();
  });

  test("the owner resets the password, then turns the login off and on", async ({ page, browser }) => {
    // Staff is logged in elsewhere
    const other = await browser.newContext();
    const staffPage = await other.newPage();
    await loginAs(staffPage, staff.email, staff.password);
    await expect(staffPage.getByRole("heading", { name: "New Bill" })).toBeVisible();

    await login(page);
    await page.goto("/settings/staff");
    const row = page.getByRole("list", { name: "Logins" }).locator("li", { hasText: staff.email });
    await row.getByRole("button", { name: "New password" }).click();
    await row.getByLabel(`New password for ${staff.name}`).fill("reset-pass-3");
    await row.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByText(`New password set for ${staff.name}`)).toBeVisible();

    // The reset logged them out
    await staffPage.goto("/bills");
    await expect(staffPage).toHaveURL(/\/login$/);
    await loginAs(staffPage, staff.email, "reset-pass-3");
    await expect(staffPage.getByRole("heading", { name: "New Bill" })).toBeVisible();

    // Turn off: logged out at once and cannot log in
    await row.getByRole("button", { name: "Turn off login" }).click();
    await expect(row.getByText("OFF", { exact: true })).toBeVisible();
    await staffPage.goto("/bills");
    await expect(staffPage).toHaveURL(/\/login$/);
    await loginAs(staffPage, staff.email, "reset-pass-3");
    await expect(staffPage.getByText("This login is turned off. Ask the owner.")).toBeVisible();

    // Turn back on
    await row.getByRole("button", { name: "Turn on login" }).click();
    await expect(row.getByText("OFF", { exact: true })).toHaveCount(0);
    await loginAs(staffPage, staff.email, "reset-pass-3");
    await expect(staffPage.getByRole("heading", { name: "New Bill" })).toBeVisible();
    await other.close();

    // The owner has no "turn off" for their own login
    const me = page.getByRole("list", { name: "Logins" }).locator("li", { hasText: "(you)" });
    await expect(me.getByRole("button", { name: "Turn off login" })).toHaveCount(0);
  });
});
