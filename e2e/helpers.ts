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
