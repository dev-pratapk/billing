import { describe, expect, it } from "vitest";
import { renderBillPdf } from "./render";
import type { BillDocument } from "./types";

const doc = {
  invoiceNo: "VGR-000123", invoiceDate: "2026-12-03T10:30:00Z", status: "paid", paymentMode: "cash", payments: [], staff: null,
  shop: { name: "VGR Boutique", tagline: null, address: null, phone1: null, phone2: null, footer: null },
  customer: null, logo: null, billLink: null, shareToken: null,
  items: [{ name: "Saree", qty: 1, mrp: "1000", rate: "900", lineTotal: "900" }],
  subtotal: "900", billDiscountAmount: "0", roundOff: "0", grandTotal: "900", saved: "100",
} as unknown as BillDocument;

const pages = (d: BillDocument) => renderBillPdf(d, "a4").getNumberOfPages();

describe("A4 bill (P1)", () => {
  it("is one A4 page with the bill number as the PDF title", () => {
    const pdf = renderBillPdf(doc, "a4");
    expect(pdf.getNumberOfPages()).toBe(1);
    expect(pdf.output()).toContain("Bill VGR-000123");
  });
  it("adds a QR only when there is a bill link", () => {
    const size = (d: BillDocument) => renderBillPdf(d, "a4").output().length;
    expect(size({ ...doc, billLink: "https://shop.test/b/abc" })).toBeGreaterThan(size(doc) + 500);
  });
  it("continues long bills on more pages", () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ name: `Item ${i} · Red`, qty: 1, mrp: "500", rate: "450", lineTotal: "450" }));
    expect(pages({ ...doc, items } as unknown as BillDocument)).toBeGreaterThan(1);
  });
});
