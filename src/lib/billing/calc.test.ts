import { describe, expect, it } from "vitest";
import { calcBill, calcLine, CalcError, roundToRupee } from "./calc";
import { parsePercentToBasis, parseRupeesToPaise, paiseToDbString, percentOf } from "./money";

const line = (over: Partial<Parameters<typeof calcLine>[0]> = {}) => ({
  qty: 1,
  rate: 100_000, // ₹1000
  mrp: null,
  discountType: null as "amount" | "percent" | null,
  discountValue: 0,
  ...over,
});

describe("money parsing", () => {
  it("reads rupees into paise", () => {
    expect(parseRupeesToPaise("1200")).toBe(120_000);
    expect(parseRupeesToPaise("1200.5")).toBe(120_050);
    expect(parseRupeesToPaise("1,200.50")).toBe(120_050);
    expect(parseRupeesToPaise("₹ 99.99")).toBe(9_999);
  });
  it("refuses bad amounts", () => {
    expect(parseRupeesToPaise("")).toBeNull();
    expect(parseRupeesToPaise("10.555")).toBeNull();
    expect(parseRupeesToPaise("-5")).toBeNull();
    expect(parseRupeesToPaise("abc")).toBeNull();
  });
  it("writes paise as a 2-decimal string", () => {
    expect(paiseToDbString(120_050)).toBe("1200.50");
    expect(paiseToDbString(5)).toBe("0.05");
    expect(paiseToDbString(-250)).toBe("-2.50");
  });
  it("reads percents in hundredths", () => {
    expect(parsePercentToBasis("10")).toBe(1000);
    expect(parsePercentToBasis("12.5")).toBe(1250);
    expect(parsePercentToBasis("101")).toBe(10100);
    expect(parsePercentToBasis("1.234")).toBeNull();
  });
});

describe("rounding", () => {
  it("rounds the grand total to the nearest rupee, half up", () => {
    expect(roundToRupee(1050)).toBe(1100); // ₹10.50 → ₹11
    expect(roundToRupee(1049)).toBe(1000); // ₹10.49 → ₹10
    expect(roundToRupee(1000)).toBe(1000);
    expect(roundToRupee(94500)).toBe(94500); // ₹945 stays
  });
  it("percent discounts round half up to the paisa", () => {
    expect(percentOf(10_000, 1000)).toBe(1000); // 10% of ₹100
    expect(percentOf(333, 3333)).toBe(111); // 33.33% of ₹3.33 = 1.1099 → 1.11
    expect(percentOf(5, 5000)).toBe(3); // 50% of 0.05 = 0.025 → 0.03
  });
});

describe("item discounts", () => {
  it("₹ discount takes the amount off the line", () => {
    const r = calcLine(line({ qty: 2, discountType: "amount", discountValue: 15_000 }));
    expect(r.gross).toBe(200_000);
    expect(r.discountAmount).toBe(15_000);
    expect(r.lineTotal).toBe(185_000);
  });
  it("% discount is worked out on the line", () => {
    const r = calcLine(line({ qty: 3, rate: 50_000, discountType: "percent", discountValue: 1000 }));
    expect(r.gross).toBe(150_000);
    expect(r.discountAmount).toBe(15_000);
    expect(r.lineTotal).toBe(135_000);
  });
  it("caps a ₹ discount at the line amount", () => {
    const r = calcLine(line({ discountType: "amount", discountValue: 999_999_00 }));
    expect(r.discountAmount).toBe(100_000);
    expect(r.lineTotal).toBe(0);
  });
  it("caps a 100%+ discount at the line amount", () => {
    const r = calcLine(line({ discountType: "percent", discountValue: 15_000 }));
    expect(r.discountAmount).toBe(100_000);
  });
  it("refuses negative discounts and a discount without a type", () => {
    expect(() => calcLine(line({ discountType: "amount", discountValue: -1 }))).toThrow(CalcError);
    expect(() => calcLine(line({ discountType: null, discountValue: 500 }))).toThrow(CalcError);
  });
});

describe("bill totals (PLAN.md section 5)", () => {
  it("worked example: item discount, bill % discount, no round-off", () => {
    // Saree ₹1,200 × 2, ₹100 off the line  → 2,400 − 100 = 2,300
    // Hamper ₹50 × 1                       →                    50
    // subtotal                             →                 2,350
    // bill 10%                             →   235 off → 2,115.00
    // grand total (already whole rupees)   →                 2,115
    const r = calcBill({
      items: [
        line({ qty: 2, rate: 120_000, discountType: "amount", discountValue: 10_000 }),
        line({ qty: 1, rate: 5_000 }),
      ],
      billDiscountType: "percent",
      billDiscountValue: 1000,
    });
    expect(r.subtotal).toBe(235_000);
    expect(r.billDiscountAmount).toBe(23_500);
    expect(r.afterDiscount).toBe(211_500);
    expect(r.grandTotal).toBe(211_500);
    expect(r.roundOff).toBe(0);
  });

  it("whole-rupee totals need no round-off", () => {
    const r = calcBill({ items: [line({ rate: 105_000 })], billDiscountType: null, billDiscountValue: 0 });
    expect(r.grandTotal).toBe(105_000);
    expect(r.roundOff).toBe(0);
  });

  it("₹1050.50 rounds half up to ₹1051 (round-off +₹0.50)", () => {
    const r = calcBill({ items: [line({ rate: 105_050 })], billDiscountType: null, billDiscountValue: 0 });
    expect(r.grandTotal).toBe(105_100);
    expect(r.roundOff).toBe(50);
  });

  it("₹1049.99 rounds down to ₹1050 (round-off +₹0.01)", () => {
    const r = calcBill({ items: [line({ rate: 104_999 })], billDiscountType: null, billDiscountValue: 0 });
    expect(r.grandTotal).toBe(105_000);
    expect(r.roundOff).toBe(1);
  });

  it("round-off can be negative: ₹990.40 becomes ₹990", () => {
    const r = calcBill({ items: [line({ rate: 99_040 })], billDiscountType: null, billDiscountValue: 0 });
    expect(r.grandTotal).toBe(99_000);
    expect(r.roundOff).toBe(-40);
    expect(r.roundOff).toBe(r.grandTotal - r.afterDiscount);
  });

  it("'You saved' is the MRP difference plus every discount", () => {
    const r = calcBill({
      items: [
        line({ qty: 2, rate: 100_000, mrp: 150_000, discountType: "amount", discountValue: 5_000 }),
        line({ qty: 1, rate: 40_000, mrp: 40_000 }),
      ],
      billDiscountType: "amount",
      billDiscountValue: 10_000,
    });
    // MRP difference: 2 × 50,000 = 100,000 ; item discount 5,000 ; bill discount 10,000
    expect(r.saved).toBe(115_000);
  });

  it("bill ₹ discount is capped at the subtotal", () => {
    const r = calcBill({ items: [line({ rate: 30_000 })], billDiscountType: "amount", billDiscountValue: 90_000 });
    expect(r.billDiscountAmount).toBe(30_000);
    expect(r.grandTotal).toBe(0);
  });

  it("refuses an empty bill", () => {
    expect(() => calcBill({ items: [], billDiscountType: null, billDiscountValue: 0 })).toThrow(CalcError);
  });
});
