import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Phase 4: customers, bill history, bill detail, cancel.
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const randomMobile = () => `9${Math.floor(100000000 + Math.random() * 899999999)}`;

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

async function saveBill(page: Page, sku: string, opts: { phone?: string; name?: string; qty?: number; pay?: "cash" | "upi" | "card" }) {
  await page.goto("/");
  await page.getByLabel("Scan barcode").fill(sku);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Items in this bill").locator("li")).toHaveCount(1);
  for (let i = 1; i < (opts.qty ?? 1); i++) await page.getByLabel("One more").click();
  if (opts.phone) {
    await page.getByLabel("Customer phone").fill(opts.phone);
    if (opts.name) await page.getByLabel("Customer name").fill(opts.name);
  } else {
    await page.getByLabel("Walk-in").check();
  }
  if (opts.pay && opts.pay !== "cash") await page.getByRole("button", { name: opts.pay, exact: true }).click();
  await page.getByRole("button", { name: /Save bill/ }).first().click();
  await expect(page.getByText("Bill saved")).toBeVisible();
  return (await page.getByText(/^VGR-\d{4,}$/).innerText()).trim();
}

test.describe("P4-01 customers", () => {
  test("a customer appears with bills and total spent; search by phone finds them", async ({ page }) => {
    const name = `Hist Cust ${uniq()}`;
    const phone = randomMobile();
    await login(page);
    const sku = await createProduct(page, `Cust item ${uniq()}`, "Lilac", "400", "10");
    await saveBill(page, sku, { phone, name, qty: 2 }); // 800
    await page.getByRole("button", { name: "New Bill" }).click();
    await saveBill(page, sku, { phone, name, qty: 1 }); // 400

    await page.goto("/customers");
    await page.getByLabel("Search customers").fill(phone);
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    const row = page.locator("ul.divide-y > li", { hasText: phone });
    await expect(row).toBeVisible();
    await expect(row).toContainText("2 bills");
    await expect(row).toContainText("₹1,200.00");

    await row.click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText("Total spent")).toBeVisible();
    await expect(page.locator("ul.divide-y > li")).toHaveCount(2);
  });
});

test.describe("P4-02 bills", () => {
  test("filter by payment, open a bill, cancel it: stock goes back and the bill is marked cancelled", async ({ page }) => {
    await login(page);
    const sku = await createProduct(page, `Cancel me ${uniq()}`, "Mint", "250", "5");
    const invoiceNo = await saveBill(page, sku, { qty: 2, pay: "upi" }); // stock 5 -> 3

    // Filter: UPI finds it, card does not
    await page.goto(`/bills?q=${invoiceNo}&pay=upi`);
    const link = page.getByRole("link", { name: new RegExp(invoiceNo) });
    await expect(link).toBeVisible();
    await page.goto(`/bills?q=${invoiceNo}&pay=card`);
    await expect(page.getByText("No bills match these filters.")).toBeVisible();

    // Open the bill and check the items and total
    await page.goto(`/bills?q=${invoiceNo}`);
    await page.getByRole("link", { name: new RegExp(invoiceNo) }).click();
    await expect(page.getByRole("heading", { name: invoiceNo })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    await expect(page.getByText("2 × ₹250.00")).toBeVisible();
    await expect(page.getByText("₹500.00", { exact: true }).first()).toBeVisible();

    // Download from the detail page
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
    expect(download.suggestedFilename()).toBe(`${invoiceNo}_Customer.pdf`);

    // Cancel: the app asks first ("Keep the bill" does nothing), then CANCELLED and stock back
    await page.getByRole("button", { name: "Cancel this bill" }).click();
    await expect(page.getByRole("dialog")).toContainText(`Cancel bill ${invoiceNo}?`);
    await page.getByRole("button", { name: "Keep the bill" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel this bill" }).click();
    await page.getByRole("button", { name: "Yes, cancel bill" }).click();
    await expect(page.getByText("CANCELLED", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel this bill" })).toHaveCount(0);

    await page.goto("/products");
    const card = page.locator("ul.grid > li").filter({ has: page.locator("p.font-mono", { hasText: sku }) });
    await expect(card.locator("li", { hasText: sku })).toContainText("5 pcs");

    // The cancelled bill stays in the list
    await page.goto(`/bills?q=${invoiceNo}&status=cancelled`);
    await expect(page.getByRole("link", { name: new RegExp(invoiceNo) })).toBeVisible();
  });
});

test.describe("P4-02 bills: date range and resend", () => {
  test("date range filter, and resend on WhatsApp from the bill page", async ({ page }) => {
    await login(page);
    const sku = await createProduct(page, `Resend ${uniq()}`, "Peach", "300", "5");
    const phone = randomMobile();
    const invoiceNo = await saveBill(page, sku, { phone, name: "Resend Cust", qty: 1 });

    // Today's date range (Kolkata) includes it; a range in 2000 does not
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    await page.goto(`/bills?from=${today}&to=${today}&q=${invoiceNo}`);
    await expect(page.getByRole("link", { name: new RegExp(invoiceNo) })).toBeVisible();
    await page.goto(`/bills?from=2000-01-01&to=2000-01-02&q=${invoiceNo}`);
    await expect(page.getByText("No bills match these filters.")).toBeVisible();

    // Resend from the bill page: WhatsApp opens the customer's number with the bill link
    await page.goto(`/bills?q=${invoiceNo}`);
    await page.getByRole("link", { name: new RegExp(invoiceNo) }).click();
    await expect(page.getByRole("button", { name: "Send on WhatsApp" })).toBeEnabled({ timeout: 30_000 });
    const popupPromise = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Send on WhatsApp" }).click();
    const popup = await popupPromise;
    await expect.poll(() => popup.url()).toContain("phone=");
    const url = new URL(popup.url());
    expect(url.searchParams.get("phone")).toBe(`91${phone}`);
    expect(url.searchParams.get("text")).toMatch(/\/b\/[a-f0-9]{64}/);
  });
});
