import { describe, expect, it } from "vitest";
import { renderBillPdf } from "./render";
import type { BillDocument } from "./types";

// 1×1 red PNG
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const doc: BillDocument = {
  invoiceId: "00000000-0000-0000-0000-000000000001",
  invoiceNo: "VGR-0001",
  invoiceDate: "2026-12-01T06:30:00.000Z",
  status: "paid",
  shop: { name: "VGR Boutique", address: "Main Road, Veppur", phone1: "9787698830", phone2: null, footer: null },
  customer: { name: "Priya", phone: "9876543210" },
  items: [{ name: "Kanchi saree", mrp: null, qty: 1, rate: "1200.00", discountAmount: "0.00", lineTotal: "1200.00" }],
  subtotal: "1200.00",
  billDiscountAmount: "0.00",
  roundOff: "0.00",
  grandTotal: "1200.00",
  saved: "0.00",
  paymentMode: "cash",
  shareToken: null,
  pdfKey: null,
  whatsappTemplate: "{bill_link}",
};

const hasImage = (size: "a4" | "thermal80", d: BillDocument) => renderBillPdf(d, size).output().includes("/Subtype /Image");

describe("bill PDF logo", () => {
  it("draws the logo on A4 and 80 mm bills when there is one", () => {
    expect(hasImage("a4", { ...doc, logo: PNG })).toBe(true);
    expect(hasImage("thermal80", { ...doc, logo: PNG })).toBe(true);
  });
  it("has no image without a logo, and a broken logo does not stop the bill", () => {
    expect(hasImage("a4", doc)).toBe(false);
    expect(() => renderBillPdf({ ...doc, logo: "data:image/png;base64,AAAA" }, "a4")).not.toThrow();
  });
});
