/**
 * CSV for Excel and Sheets. Quotes fields with commas, quotes or line breaks, doubles quotes inside.
 * Text cells that start with = + - @ get a leading apostrophe, so a name cannot become a formula.
 */
export function csvCell(value: unknown, text = true): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: string[], rows: unknown[][], textCols: boolean[] = []): string {
  const lines = [headers.map((h) => csvCell(h)).join(",")];
  for (const r of rows) {
    lines.push(r.map((v, i) => csvCell(v, textCols[i] ?? typeof v === "string")).join(","));
  }
  return `﻿${lines.join("\r\n")}\r\n`; // BOM so Excel reads Tamil and rupee text correctly
}
