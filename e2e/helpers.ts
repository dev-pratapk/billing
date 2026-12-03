import { expect, type Page } from "@playwright/test";

export const OWNER = {
  email: process.env.E2E_EMAIL ?? "owner@vgr.test",
  password: process.env.E2E_PASSWORD ?? "test-pass-123",
};

export async function login(page: Page) {
  // Headless Chromium crashes while drawing a bill PDF (fonts, logo) in the hidden print frame that
  // the app uses to print. Real Chrome prints fine. Drop those frames here; a test that wants to
  // count prints installs its own check on top of this one.
  await page.addInitScript(() => {
    const append = Node.prototype.appendChild;
    Node.prototype.appendChild = function <T extends Node>(this: Node, n: T): T {
      if (n instanceof HTMLIFrameElement && String(n.src).startsWith("blob:")) return n;
      return append.call(this, n) as T;
    };
  });
  await page.goto("/login");
  await page.fill("#email", OWNER.email);
  await page.fill("#password", OWNER.password);
  await page.click("button[type=submit]");
  await expect(page.getByRole("heading", { name: "New Bill" })).toBeVisible();
}

/** The visible main nav: sidebar on desktop, bottom bar on mobile (not the list pagers). */
export function nav(page: Page) {
  return page.locator("nav[aria-label='Main']:visible").first();
}

/** The strip that shows the bill just saved (there is no success page, ADR 0018). */
export function lastBill(page: Page) {
  return page.getByRole("status", { name: "Last bill" });
}

/** After Save: waits for the screen to clear for the next bill, returns the saved bill number. */
export async function savedBillNo(page: Page): Promise<string> {
  await expect(page.getByText("Scan an item, or search for one above.")).toBeVisible();
  return (await lastBill(page).locator("span.font-semibold").first().innerText()).trim();
}

/** Opens the bill just saved (its page has PDF, print and WhatsApp). Returns its id. */
export async function openLastBill(page: Page): Promise<string> {
  await lastBill(page).getByRole("link", { name: "Open bill" }).click();
  await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

/** Opens the phone's Filters sheet (retried: a tap before the page is live does nothing). */
async function openFilters(page: Page): Promise<boolean> {
  const button = page.getByRole("button", { name: /^Filters/ });
  const inline = page.getByLabel("Sort products").filter({ visible: true });
  await expect(button.or(inline).first()).toBeVisible(); // the page has loaded
  if (!(await button.isVisible())) return false;
  await expect(async () => {
    if (!(await page.getByRole("dialog").isVisible())) await button.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return true;
}

/** Product list filters (category, order): inline on wide screens, in the Filters sheet on phones. */
export async function productFilter(page: Page, label: "Filter by category" | "Sort products", option: string) {
  const onPhone = await openFilters(page);
  await page.getByLabel(label).filter({ visible: true }).selectOption({ label: option });
  if (onPhone) {
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0); // wait for the sheet to finish closing
  }
}

/** Cards or List view of the product list. */
export async function productView(page: Page, view: "Cards" | "List") {
  const onPhone = await openFilters(page);
  await page.getByRole("group", { name: "View" }).filter({ visible: true }).getByRole("button", { name: view }).click();
  if (onPhone) {
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0); // wait for the sheet to finish closing
  }
}

/** Answers the app's "Are you sure?" box (an in-page dialog, not the browser's confirm). */
export async function confirmBox(page: Page, button: string | RegExp) {
  const box = page.getByRole("alertdialog");
  await box.getByRole("button", { name: button }).click();
  await expect(box).toHaveCount(0);
}

/** Log out from the account menu (top bar on phones, sidebar on desktop). */
export async function logOut(page: Page, answer: "Log out" | "Stay" = "Log out") {
  await page.getByRole("button", { name: "Account menu" }).filter({ visible: true }).first().click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await confirmBox(page, answer);
}

/** Opens a main screen: from the sidebar or bottom bar, or from the phone's More sheet. */
export async function openNav(page: Page, name: string) {
  const link = nav(page).getByRole("link", { name, exact: true });
  if (await link.count()) return link.click();
  await nav(page).getByRole("button", { name: "More" }).click();
  await page.getByRole("list", { name: "More places" }).getByRole("link", { name, exact: true }).click();
}
