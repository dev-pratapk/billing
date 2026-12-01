import { describe, expect, it } from "vitest";
import { calcBill } from "./calc";
import { totalsMatch } from "./verify-totals";

const bill = calcBill({
  items: [{ qty: 2, rate: 100_000, mrp: 120_000, discountType: "amount", discountValue: 5_000 }],
  billDiscountType: "percent",
  billDiscountValue: 1000,
});
const shown = {
  subtotal: "1950.00",
  grandTotal: "1755.00",
  roundOff: "0.00",
  billDiscountAmount: "195.00",
  saved: "645.00", // MRP diff 2 × 200 = 400, + item 50, + bill 195
};

describe("totalsMatch", () => {
  it("accepts totals that match the server calculation", () => {
    expect(totalsMatch(bill, shown)).toBe(true);
  });
  it.each([
    ["grand total", { grandTotal: "1756.00" }],
    ["subtotal", { subtotal: "1960.00" }],
    ["round-off", { roundOff: "0.01" }],
    ["bill discount", { billDiscountAmount: "200.00" }],
    ["saved", { saved: "650.00" }],
  ])("refuses a changed %s", (_name, change) => {
    expect(totalsMatch(bill, { ...shown, ...change })).toBe(false);
  });
});
