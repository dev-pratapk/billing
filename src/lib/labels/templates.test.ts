import { describe, expect, it } from "vitest";
import { LABEL_TEMPLATES, labelCss, perPage, templateById } from "./templates";

describe("label templates", () => {
  it("every sheet fits its page", () => {
    for (const t of LABEL_TEMPLATES) {
      const right = t.left + t.cols * t.w + (t.cols - 1) * t.gapX;
      const bottom = t.top + t.rows * t.h + (t.rows - 1) * t.gapY;
      expect(right, t.id).toBeLessThanOrEqual(t.pageW + 0.01);
      expect(bottom, t.id).toBeLessThanOrEqual(t.pageH + 0.01);
    }
  });
  it("knows how many labels a page holds and falls back to the A4 65-up sheet", () => {
    expect(perPage(templateById("a4-65"))).toBe(65);
    expect(perPage(templateById("roll-2x38x25"))).toBe(2);
    expect(templateById("nope").id).toBe("a4-65");
  });
  it("print CSS sets the page size the printer uses", () => {
    expect(labelCss(templateById("roll-50x25"))).toContain("@page { size: 50mm 25mm; margin: 0; }");
  });
});
