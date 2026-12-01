import { describe, expect, it } from "vitest";
import { normalisePhone } from "./phone";

describe("normalisePhone", () => {
  it.each([
    ["9787698830", "9787698830"],
    ["+91 97876 98830", "9787698830"],
    ["+91-9787698830", "9787698830"],
    ["09787698830", "9787698830"],
    ["  91 9787698830 ", "9787698830"],
  ])("%s -> %s", (input, expected) => {
    expect(normalisePhone(input)).toBe(expected);
  });

  it.each(["", "12345", "97876988301", "abcdefghij", "+1 555 123 4567"])("refuses %s", (input) => {
    expect(normalisePhone(input)).toBeNull();
  });
});
