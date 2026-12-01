import { describe, expect, it } from "vitest";
import { money } from "./render";

describe("money in the PDF", () => {
  it.each([
    ["0", "Rs. 0.00"],
    ["5", "Rs. 5.00"],
    ["999.5", "Rs. 999.50"],
    ["1000", "Rs. 1,000.00"],
    ["125000.25", "Rs. 1,25,000.25"], // Indian grouping
    ["-250", "-Rs. 250.00"],
  ])("%s → %s", (input, expected) => {
    expect(money(input)).toBe(expected);
  });
});
