import { describe, expect, it } from "vitest";
import { refundFor } from "./calc";

describe("refundFor", () => {
  it("returns the paid share of one item, including the bill discount", () => {
    // Bill: subtotal ₹1,950, 10% off → paid ₹1,755. Item: 2 × … line ₹1,900, return 1.
    expect(refundFor({ lineTotal: 190_000, qty: 2, returnQty: 1, grandTotal: 175_500, subtotal: 195_000 })).toBe(85_500);
  });
  it("full return of all units refunds the whole paid share of that line", () => {
    expect(refundFor({ lineTotal: 190_000, qty: 2, returnQty: 2, grandTotal: 175_500, subtotal: 195_000 })).toBe(171_000);
  });
  it("no bill discount and no round-off: refund equals the unit price paid", () => {
    expect(refundFor({ lineTotal: 120_000, qty: 3, returnQty: 1, grandTotal: 360_000, subtotal: 360_000 })).toBe(40_000);
  });
  it("rounds half up to the paisa", () => {
    // 1 paisa × 1/1 × (1 / 2) = 0.5 → 1
    expect(refundFor({ lineTotal: 1, qty: 1, returnQty: 1, grandTotal: 1, subtotal: 2 })).toBe(1);
    // 333 / 4 = 83.25 → 83 (rounds down)
    expect(refundFor({ lineTotal: 333, qty: 2, returnQty: 1, grandTotal: 1, subtotal: 2 })).toBe(83);
  });
  it("refuses bad quantities", () => {
    expect(() => refundFor({ lineTotal: 100, qty: 1, returnQty: 2, grandTotal: 100, subtotal: 100 })).toThrow();
    expect(() => refundFor({ lineTotal: 100, qty: 1, returnQty: 0, grandTotal: 100, subtotal: 100 })).toThrow();
  });
});
