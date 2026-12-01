import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "./csv";

describe("CSV cells", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('Priya, "Sharma"')).toBe('"Priya, ""Sharma"""');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
  });
  it("neutralises formulas in text", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+91")).toBe("'+91");
    expect(csvCell("-5", false)).toBe("-5");
  });
  it("leaves numbers and empty values alone", () => {
    expect(csvCell(1200.5, false)).toBe("1200.5");
    expect(csvCell(null)).toBe("");
  });
});

describe("toCsv", () => {
  it("writes a header, rows, and a BOM", () => {
    const out = toCsv(["Bill", "Total"], [["VGR-0001", 1200.5]], [true, false]);
    expect(out.startsWith("﻿Bill,Total\r\n")).toBe(true);
    expect(out.endsWith("VGR-0001,1200.5\r\n")).toBe(true);
  });
});
