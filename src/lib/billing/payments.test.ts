import { describe, expect, it } from "vitest";
import { checkSplit, paymentText, splitParts } from "./payments";

describe("split payment", () => {
  it("keeps only modes with money, in a fixed order", () => {
    expect(splitParts({ upi: 70000, cash: 50000, card: 0 })).toEqual([
      { mode: "cash", amount: 50000 },
      { mode: "upi", amount: 70000 },
    ]);
  });
  it("must add up to the bill, with two or more modes", () => {
    expect(checkSplit([{ mode: "cash", amount: 50000 }, { mode: "upi", amount: 70000 }], 120000)).toBeNull();
    expect(checkSplit([{ mode: "cash", amount: 50000 }, { mode: "upi", amount: 60000 }], 120000)).toBe("Split is ₹100 short of the bill.");
    expect(checkSplit([{ mode: "cash", amount: 50050 }, { mode: "upi", amount: 70000 }], 120000)).toBe("Split is ₹0.50 more than the bill.");
    expect(checkSplit([{ mode: "cash", amount: 120000 }], 120000)).toMatch(/two or more/);
    expect(checkSplit([{ mode: "cash", amount: 0 }, { mode: "upi", amount: 120000 }], 120000)).toMatch(/above ₹0/);
    expect(checkSplit([{ mode: "cash", amount: 1 }, { mode: "cash", amount: 119999 }], 120000)).toMatch(/once/);
  });
  it("reads as one line on the bill", () => {
    expect(paymentText("mixed", [{ mode: "cash", amount: 50000 }, { mode: "upi", amount: 70050 }])).toBe("Cash ₹500 + UPI ₹700.50");
    expect(paymentText("upi")).toBe("UPI");
    expect(paymentText("mixed", [{ mode: "card", amount: 100 }], "Rs.")).toBe("Card Rs.1");
  });
});
