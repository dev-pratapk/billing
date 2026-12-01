import { describe, expect, it } from "vitest";
import { freeSeqs, needsTopUp, nextSeq } from "./numbers";

const b = (fromSeq: number, toSeq: number) => ({ blockId: `b${fromSeq}`, prefix: "VGR", fromSeq, toSeq });

describe("offline bill numbers", () => {
  it("uses the lowest free reserved number, across blocks", () => {
    const blocks = [b(201, 203), b(101, 103)];
    expect(nextSeq(blocks, [])?.seq).toBe(101);
    expect(nextSeq(blocks, [101, 102])?.seq).toBe(103);
    expect(nextSeq(blocks, [101, 102, 103])).toMatchObject({ seq: 201, block: { blockId: "b201" } });
  });
  it("returns null when every reserved number is used", () => {
    expect(nextSeq([b(1, 2)], [1, 2])).toBeNull();
    expect(nextSeq([], [])).toBeNull();
  });
  it("counts free numbers and asks for more below one block", () => {
    expect(freeSeqs([b(1, 5)], [2, 4])).toEqual([1, 3, 5]);
    expect(needsTopUp([b(1, 50)], [], 50)).toBe(false);
    expect(needsTopUp([b(1, 50)], [1], 50)).toBe(true);
  });
});
