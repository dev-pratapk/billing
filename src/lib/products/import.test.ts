import { describe, expect, it } from "vitest";
import { buildImport, parseCsv, tableToRows, templateCsv } from "./import";

describe("parseCsv", () => {
  it("reads quotes, commas inside quotes, CRLF and a BOM", () => {
    const t = parseCsv('﻿Name,Price\r\n"Saree, silk",1200\r\n"He said ""hi""",5\r\n');
    expect(t).toEqual([["Name", "Price"], ["Saree, silk", "1200"], ['He said "hi"', "5"]]);
  });
  it("reads semicolon files (some Excel settings) and skips empty lines", () => {
    expect(parseCsv("Name;Price\n\nA;1\n")).toEqual([["Name", "Price"], ["A", "1"]]);
  });
});

describe("tableToRows", () => {
  it("finds the header row by its names, even below a title, and maps common column names", () => {
    const r = tableToRows([["VGR stock list"], ["Item", "Color", "Rate", "Qty"], ["Kurti", "Red", 650, 3]]);
    expect(r).toMatchObject({ ok: true, rows: [{ line: 3, name: "Kurti", colour: "Red", price: "650", stock: "3" }] });
  });
  it("explains a file without the needed columns", () => {
    expect(tableToRows([["Hello", "World"], ["a", "b"]])).toMatchObject({ ok: false });
  });
  it("the template reads back cleanly", () => {
    const r = tableToRows(parseCsv(templateCsv()));
    expect(r.ok && buildImport(r.rows).every((p) => p.problems.length === 0)).toBe(true);
  });
});

describe("buildImport", () => {
  const row = (line: number, o: Partial<Record<string, string>>) => ({
    line, name: "", category: "", description: "", colour: "", size: "", price: "", mrp: "", cost: "", stock: "", low: "", barcode: "", ...o,
  });
  it("groups rows by product name (any case) into sizes and colours", () => {
    const ps = buildImport([
      row(2, { name: "Kurti", category: "Kurti", colour: "Red", size: "M", price: "₹1,200", stock: "3" }),
      row(3, { name: "kurti", colour: "Red", size: "L", price: "1200.50" }),
    ]);
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ name: "Kurti", category: "Kurti", lines: [2, 3], problems: [] });
    expect(ps[0].variants.map((v) => [v.size, v.sellingPrice, v.openingStock])).toEqual([["M", 1200, 3], ["L", 1200.5, 0]]);
  });
  it("gives a plain reason for every bad cell", () => {
    const [p] = buildImport([row(5, { name: "X", price: "abc", stock: "1.5", barcode: "AB CD" })]);
    expect(p.problems).toEqual([
      'Row 5: selling price "abc" is not a number',
      'Row 5: opening stock "1.5" must be a whole number',
      'Row 5: barcode "AB CD" has spaces or odd characters',
    ]);
  });
  it("refuses duplicates in the file, existing names and used barcodes", () => {
    const ps = buildImport(
      [
        row(2, { name: "Old saree", price: "10" }),
        row(3, { name: "New", colour: "Red", price: "10", barcode: "111" }),
        row(4, { name: "New", colour: "red", price: "10", barcode: "111" }),
        row(5, { name: "Other", price: "10", barcode: "222" }),
        row(6, { name: "", price: "10" }),
      ],
      new Set(["old saree"]),
      new Set(["222"]),
    );
    const byName = Object.fromEntries(ps.map((p) => [p.name, p.problems]));
    expect(byName["Old saree"][0]).toContain("already exists");
    expect(byName["New"]).toEqual(["Row 4: barcode 111 is also on row 3", 'Row 4: same colour and size twice for "New"']);
    expect(byName["Other"]).toEqual(["Row 5: barcode 222 is already used by another item"]);
    expect(byName["(no name, row 6)"]).toEqual(["Row 6: product name is empty"]);
  });
});
