import { describe, expect, it } from "vitest";
import { amountInWords } from "./words";

describe("amount in words", () => {
  it.each([
    ["0", "Rupees Zero Only"],
    ["1", "Rupees One Only"],
    ["19", "Rupees Nineteen Only"],
    ["99", "Rupees Ninety-Nine Only"],
    ["100", "Rupees One Hundred Only"],
    ["5899", "Rupees Five Thousand Eight Hundred Ninety-Nine Only"],
    ["12000", "Rupees Twelve Thousand Only"],
    ["100000", "Rupees One Lakh Only"],
    ["125000.5", "Rupees One Lakh Twenty-Five Thousand and Fifty Paise Only"],
    ["2345678", "Rupees Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight Only"],
    ["10000000", "Rupees One Crore Only"],
    ["1200.05", "Rupees One Thousand Two Hundred and Five Paise Only"],
  ])("%s → %s", (input, expected) => {
    expect(amountInWords(input)).toBe(expected);
  });
  it("is empty for a number it cannot say", () => {
    expect(amountInWords("abc")).toBe("");
  });
});
