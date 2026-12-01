import { describe, expect, it } from "vitest";
import { pageHref, pageInfo, parsePage } from "./paging";

describe("parsePage", () => {
  it("reads a page number and falls back to 1", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("2.5")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage(["4", "5"])).toBe(4);
  });
});

describe("pageInfo", () => {
  it("works out the rows shown", () => {
    expect(pageInfo(1, 24, 100)).toMatchObject({ page: 1, pages: 5, offset: 0, first: 1, last: 24, hasPrev: false, hasNext: true });
    expect(pageInfo(5, 24, 100)).toMatchObject({ page: 5, offset: 96, first: 97, last: 100, hasNext: false });
  });
  it("clamps a page past the end to the last page", () => {
    expect(pageInfo(99, 24, 100)).toMatchObject({ page: 5, first: 97 });
  });
  it("handles no rows", () => {
    expect(pageInfo(1, 24, 0)).toMatchObject({ page: 1, pages: 1, first: 0, last: 0, hasPrev: false, hasNext: false });
  });
});

describe("pageHref", () => {
  it("keeps filters and drops page 1", () => {
    expect(pageHref("/bills", { q: "VGR", status: "" }, 1)).toBe("/bills?q=VGR");
    expect(pageHref("/bills", { q: "VGR" }, 3)).toBe("/bills?q=VGR&page=3");
    expect(pageHref("/products", {}, 1)).toBe("/products");
  });
});
