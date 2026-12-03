import { describe, expect, it } from "vitest";
import { renderBillPdf } from "./render";
import { toThermalGreys } from "./thermal-logo";
import type { BillDocument } from "./types";

// 80 mm receipt, design 12A (ADR 0020)
const item = (n: number) => ({ name: `Saree ${n} · Maroon`, mrp: "1500.00", qty: 1, rate: "1200.00", discountAmount: "0.00", lineTotal: "1200.00" });
const doc: BillDocument = {
  invoiceId: "00000000-0000-0000-0000-000000000001",
  invoiceNo: "VGR-0001",
  invoiceDate: "2026-12-03T03:07:00.000Z",
  status: "paid",
  shop: { name: "VGR Boutique", address: "Service Road, Veppur", phone1: "9787698830", phone2: "7092510256", footer: "Exchange within 7 days with this bill." },
  customer: { name: "Maa", phone: "8056948463" },
  items: [item(1)],
  subtotal: "1200.00",
  billDiscountAmount: "0.00",
  roundOff: "0.00",
  grandTotal: "1200.00",
  saved: "300.00",
  paymentMode: "mixed",
  payments: [{ mode: "cash", amount: 50000 }, { mode: "upi", amount: 70000 }],
  shareToken: "abc",
  pdfKey: null,
  whatsappTemplate: "{bill_link}",
  staff: "Priya",
};
const receipt = (d: BillDocument) => renderBillPdf(d, "thermal80");
const fills = (d: BillDocument) => (receipt(d).output().match(/ re\s*\n?f/g) ?? []).length;

describe("80 mm receipt", () => {
  it("is 80 mm wide and as long as the bill", () => {
    const one = receipt(doc);
    const ten = receipt({ ...doc, items: Array.from({ length: 10 }, (_, i) => item(i)) });
    expect(Math.round(one.internal.pageSize.getWidth())).toBe(80);
    expect(ten.internal.pageSize.getHeight()).toBeGreaterThan(one.internal.pageSize.getHeight() + 50);
  });
  it("embeds the receipt fonts (the ₹ sign needs them)", () => {
    const pdf = receipt(doc).output();
    for (const f of ["Manrope", "Cinzel", "GreatVibes"]) expect(pdf).toContain(f);
  });
  it("draws the QR only when there is a bill link", () => {
    expect(fills({ ...doc, billLink: "https://shop.test/b/abc" })).toBeGreaterThan(fills(doc) + 100);
  });
  it("renders walk-in, cancelled, discount and round off without trouble", () => {
    expect(() => receipt({ ...doc, customer: null, status: "cancelled", billDiscountAmount: "50.00", roundOff: "0.40", saved: "0.00", staff: null })).not.toThrow();
  });
});

describe("thermal logo greys", () => {
  const grey = (r: number, g: number, b: number, a: number) => {
    const px = new Uint8ClampedArray([r, g, b, a]);
    toThermalGreys(px);
    return [px[0], px[3]];
  };
  it("keeps the paper white and makes gold a mid grey, magenta darker", () => {
    expect(grey(0, 0, 0, 0)).toEqual([255, 255]); // transparent
    expect(grey(250, 250, 250, 255)).toEqual([255, 255]); // white background of a JPEG
    const gold = grey(236, 190, 70, 255)[0];
    const magenta = grey(194, 24, 91, 255)[0];
    expect(gold).toBeGreaterThan(60);
    expect(gold).toBeLessThan(150);
    expect(magenta).toBeLessThan(gold);
  });
});
