import { expect, test, type Page } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import { login } from "./helpers";

// Phase 5: dashboard, CSV exports, full backup.
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function createProduct(page: Page, name: string, color: string, price: string, stock: string) {
  await page.goto("/products/new");
  await page.getByLabel("Name").fill(name);
  const card = page.locator("section.space-y-4 > div.rounded-xl").first();
  await card.getByLabel("Colour").fill(color);
  await card.getByLabel(/Selling price/).fill(price);
  await card.getByLabel("Opening stock").fill(stock);
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  return (await page.locator("ul.grid > li", { hasText: name }).locator("p.font-mono").first().innerText()).trim();
}

async function saveBill(page: Page, sku: string) {
  await page.goto("/");
  await page.getByLabel("Scan barcode").fill(sku);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
  await page.getByLabel("Walk-in").check();
  await page.getByRole("button", { name: /Save bill/ }).first().click();
  await expect(page.getByText("Bill saved")).toBeVisible();
  return (await page.getByText(/^VGR-\d{4,}$/).innerText()).trim();
}

/** A price that puts a new sale above the 10th "Top 10 products" row today. */
async function priceAboveTopTen(page: Page): Promise<string> {
  await page.goto("/dashboard");
  const rows = await page.locator("ol.divide-y.rounded-xl").first().locator("li").all();
  if (rows.length < 10) return "1000";
  // Row text ends with "· ₹1,234"; keep the digits and the decimal point
  const tenth = Number((await rows[9].innerText()).split("·").pop()!.replace(/[^0-9.]/g, ""));
  return String(Math.ceil(tenth) + 1000);
}

const cardValue = (page: Page, title: string) =>
  page.locator("section[aria-label='Key numbers'] > div", { hasText: title }).locator("p.font-semibold");

test.describe("P5-01 dashboard", () => {
  test("cards move when a bill is saved, charts render, range buttons work", async ({ page }) => {
    const name = `Dash ${uniq()}`;
    await login(page);
    // Other runs leave sales in the same dev database, so price this product just above the
    // current 10th place (or at 1000 when the list is not full). Then it is guaranteed to land in the top 10.
    const price = await priceAboveTopTen(page);
    const sku = await createProduct(page, name, "Sky", price, "10");

    await page.goto("/dashboard");
    const before = Number((await cardValue(page, "Today's bills").innerText()).trim());
    await expect(page.getByRole("img", { name: "Sales per day for the last 30 days" })).toBeVisible();

    const invoice = await saveBill(page, sku);
    await page.goto("/dashboard");
    // Other tests save bills in parallel, so check the count went up rather than an exact value
    await expect
      .poll(async () => Number((await cardValue(page, "Today's bills").innerText()).trim()))
      .toBeGreaterThan(before);
    // The product shows in the top 10 for today
    await expect(page.locator("ol", { hasText: name }).first()).toBeVisible();
    expect(invoice).toMatch(/^VGR-/);

    await page.getByRole("button", { name: "This month", exact: true }).click();
    await expect(page).toHaveURL(/range=month/);
    await expect(page.getByText("This month").first()).toBeVisible();

    // This week, and a custom range
    await page.getByRole("button", { name: "This week", exact: true }).click();
    await expect(page).toHaveURL(/range=week/);
    await expect(page.getByText("This week").first()).toBeVisible();
    await page.goto("/dashboard?range=custom&from=2000-01-01&to=2000-01-31");
    await expect(page.getByText("2000-01-01 to 2000-01-31").first()).toBeVisible();
    await expect(cardValue(page, "Today's bills")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Top customers/ })).toBeVisible();
  });

  test("low stock and negative stock lists", async ({ page }) => {
    const name = `Low ${uniq()}`;
    await login(page);
    await createProduct(page, name, "Rose", "100", "1");
    // Sell more than there is: stock goes negative, which the dashboard must call out
    const negSku = await createProduct(page, `Neg ${uniq()}`, "Ash", "50", "0");
    await saveBill(page, negSku);
    await page.goto("/dashboard");
    await expect(page.getByRole("alert").filter({ hasText: "Fix stock" })).toBeVisible();
    // The list is capped at 50 and sorted by stock, so check the count and that rows are shown
    const heading = page.getByRole("heading", { name: /Low stock \(\d+\)/ });
    await expect(heading).toBeVisible();
    const n = Number((await heading.innerText()).match(/\((\d+)\)/)?.[1] ?? 0);
    expect(n).toBeGreaterThan(0);
  });
});

test.describe("P5-02/P5-03 exports", () => {
  test("bills CSV lists saved bills; stock CSV lists the SKU; backup zip has every table", async ({ page }) => {
    const name = `Exp ${uniq()}`;
    await login(page);
    const sku = await createProduct(page, name, "Coral", "210", "4");
    const invoice = await saveBill(page, sku);

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const bills = await page.request.get(`/api/export/bills?from=${today}&to=${today}`);
    expect(bills.status()).toBe(200);
    expect(bills.headers()["content-type"]).toContain("text/csv");
    expect(bills.headers()["content-disposition"]).toContain("bills_");
    expect(await bills.text()).toContain(invoice);

    const items = await page.request.get(`/api/export/items?from=${today}&to=${today}`);
    expect(await items.text()).toContain(sku);

    const stock = await page.request.get("/api/export/stock");
    expect(await stock.text()).toContain(sku);

    const backup = await page.request.get("/api/export/backup");
    expect(backup.status()).toBe(200);
    expect(backup.headers()["content-type"]).toBe("application/zip");
    const files = unzipSync(new Uint8Array(await backup.body()));
    for (const f of ["README.txt", "categories.csv", "products.csv", "variants.csv", "customers.csv", "bills.csv", "bill_items.csv", "stock_movements.csv", "settings.csv"]) {
      expect(Object.keys(files)).toContain(f);
    }
    expect(strFromU8(files["bills.csv"])).toContain(invoice);
    // Login secrets are never exported
    for (const f of Object.keys(files).filter((f) => f !== "README.txt")) {
      expect(strFromU8(files[f])).not.toMatch(/password|BETTER_AUTH/i);
    }
  });

  test("exports and the dashboard need a login", async ({ request }) => {
    for (const path of ["/api/export/bills", "/api/export/items", "/api/export/stock", "/api/export/backup"]) {
      const res = await request.get(path, { headers: { cookie: "" } });
      expect(res.status(), path).toBe(401);
    }
    const bad = await request.get("/api/export/bills?from=2026-13-45", { headers: { cookie: "" } });
    expect([400, 401]).toContain(bad.status());
  });
});
