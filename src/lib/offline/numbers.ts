import type { NumberBlock } from "./types";

/** Reserved numbers the laptop has not used yet, lowest first (pure; ADR 0007). */
export function freeSeqs(blocks: NumberBlock[], used: Iterable<number>): number[] {
  const taken = new Set(used);
  const out: number[] = [];
  for (const b of [...blocks].sort((a, c) => a.fromSeq - c.fromSeq)) {
    for (let s = b.fromSeq; s <= b.toSeq; s++) if (!taken.has(s)) out.push(s);
  }
  return out;
}

/** The next reserved number and its block, or null when none are left. */
export function nextSeq(blocks: NumberBlock[], used: Iterable<number>): { seq: number; block: NumberBlock } | null {
  const [seq] = freeSeqs(blocks, used);
  if (seq === undefined) return null;
  const block = blocks.find((b) => seq >= b.fromSeq && seq <= b.toSeq)!;
  return { seq, block };
}

/** True when the laptop should ask for more numbers (fewer than one block left). */
export function needsTopUp(blocks: NumberBlock[], used: Iterable<number>, blockSize = 50): boolean {
  return freeSeqs(blocks, used).length < blockSize;
}
