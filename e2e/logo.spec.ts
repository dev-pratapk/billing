import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { login } from "./helpers";

config({ path: ".env.local" });

// P1-09 logo: Settings upload to R2, shown in Settings and drawn on the bill PDF (ADR 0011).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe.configure({ mode: "serial" });

test.describe("shop logo", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "the logo is one shared setting; test it once");
  });

  test("upload, show in Settings, draw on the bill PDF, refuse bad files, remove", async ({ page }) => {
    await login(page);
    await page.goto("/settings");
    await page.waitForLoadState("networkidle"); // the file input needs the page to be interactive

    // Wrong type is refused before upload
    await page.getByLabel("Logo file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await expect(page.getByText("Use a PNG or JPG image.")).toBeVisible();

    // The server checks the bytes too, whatever the browser says
    const fake = await page.request.post("/api/settings/logo", { headers: { "content-type": "image/png" }, data: Buffer.from("%PDF-1.7 not an image") });
    expect(fake.status()).toBe(400);

    // Upload a PNG: preview shows, the image is served
    await page.getByLabel("Logo file").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByRole("img", { name: "Shop logo" })).toBeVisible();
    const img = await page.request.get("/api/settings/logo");
    expect(img.status()).toBe(200);
    expect(img.headers()["content-type"]).toBe("image/png");

    // A bill PDF downloaded now contains the logo image
    await page.goto("/bills?status=paid");
    await page.locator("ul.divide-y > li a").first().click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
    const path = await download.path();
    const bytes = (await import("node:fs")).readFileSync(path!).toString("latin1");
    expect(bytes).toContain("/Subtype /Image");

    // Remove: no logo, and the image route says so
    await page.goto("/settings");
    await page.getByRole("button", { name: "Remove logo" }).click();
    await expect(page.getByText("No logo", { exact: true })).toBeVisible();
    expect((await page.request.get("/api/settings/logo")).status()).toBe(404);
  });

  test("a new bill prefix applies to the next bill only", async ({ page }) => {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const userId = (await pool.query<{ id: string }>(`select id from "user" where email = 'owner@vgr.test'`)).rows[0].id;
      const last = (await pool.query<{ invoice_no: string }>(`select invoice_no from invoices order by invoice_date desc limit 1`)).rows[0];

      await login(page);
      await page.goto("/settings");
      await page.getByLabel("Bill prefix").fill("vgt");
      await page.getByRole("button", { name: "Save shop details" }).click();
      await expect(page.getByText("Shop details saved")).toBeVisible();

      const payload = {
        customer: null, subtotal: "10.00", bill_discount_type: null, bill_discount_value: "0", bill_discount_amount: "0.00",
        round_off: "0.00", grand_total: "10.00", payment_mode: "cash",
        items: [{ variant_id: null, item_name: "Prefix test", mrp: null, qty: 1, rate: "10", discount_type: null, discount_value: "0", discount_amount: "0.00", line_total: "10.00" }],
      };
      const r = await pool.query<{ result: { invoice_no: string } }>(`select create_invoice($1::jsonb, $2) as result`, [JSON.stringify(payload), userId]);
      expect(r.rows[0].result.invoice_no).toMatch(/^VGT-\d{4,}$/);
      // Earlier bills keep their numbers
      if (last) {
        const again = await pool.query(`select 1 from invoices where invoice_no = $1`, [last.invoice_no]);
        expect(again.rowCount).toBe(1);
      }
    } finally {
      await pool.query(`update settings set bill_prefix = 'VGR' where id = 1`);
      await pool.end();
    }
  });

  test("the logo routes need a login", async ({ request }) => {
    expect((await request.get("/api/settings/logo")).status()).toBe(401);
    expect((await request.post("/api/settings/logo", { headers: { "content-type": "image/png" }, data: PNG })).status()).toBe(401);
    expect((await request.delete("/api/settings/logo")).status()).toBe(401);
  });
});
