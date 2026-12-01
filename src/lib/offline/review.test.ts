import { describe, expect, it } from "vitest";
import { reviewOfflineBill } from "./review";
import type { OfflineBill } from "./types";

const V = "00000000-0000-4000-8000-000000000001";
const base: OfflineBill = {
  clientId: "00000000-0000-4000-8000-0000000000aa",
  deviceId: "00000000-0000-4000-8000-0000000000bb",
  seq: 12,
  invoiceNo: "VGR-0012",
  createdAt: "2026-12-01T10:00:00.000Z",
  userId: "u1",
  customer: null,
  items: [{ variantId: V, itemName: "Saree Red", mrp: null, qty: 2, rate: 100000, discountType: "percent", discountValue: 1000, snapshotPrice: 100000, discountAmount: 20000, lineTotal: 180000 }],
  billDiscountType: null,
  billDiscountValue: 0,
  paymentMode: "cash",
  subtotal: 180000,
  billDiscountAmount: 0,
  roundOff: 0,
  grandTotal: 180000,
};

describe("reviewOfflineBill", () => {
  it("a correct bill with unchanged prices needs no check", () => {
    expect(reviewOfflineBill(base, { [V]: 100000 })).toEqual({ needsReview: false, notes: [] });
  });
  it("a price changed since the laptop copy is flagged", () => {
    const r = reviewOfflineBill(base, { [V]: 120000 });
    expect(r.needsReview).toBe(true);
    expect(r.notes[0]).toContain("was ₹1000.00 on the laptop, now ₹1200.00");
  });
  it("totals that don't add up are flagged, not refused", () => {
    const r = reviewOfflineBill({ ...base, grandTotal: 150000 }, { [V]: 100000 });
    expect(r.needsReview).toBe(true);
    expect(r.notes[0]).toContain("differ from a fresh calculation");
  });
  it("a product removed since is flagged", () => {
    expect(reviewOfflineBill(base, {}).notes[0]).toContain("no longer in the product list");
  });
  it("custom items have no price to compare", () => {
    const custom = { ...base, items: [{ ...base.items[0], variantId: null, snapshotPrice: null }] };
    expect(reviewOfflineBill(custom, {}).needsReview).toBe(false);
  });
});
