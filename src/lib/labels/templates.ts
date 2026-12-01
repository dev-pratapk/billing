/**
 * Label sizes (Phase 8, P8-05). One table drives the print CSS, the screen preview and the PDF,
 * so printing and "Download PDF" always give the same labels. All sizes in mm, fonts in pt.
 */
export type LabelFonts = { shop: number; name: number; variant: number; price: number; mrp: number; code: number };

export type LabelTemplate = {
  id: string;
  name: string;
  hint: string;
  pageW: number;
  pageH: number;
  cols: number;
  rows: number;
  /** One label. */
  w: number;
  h: number;
  /** Where the first label starts on the page, and the space between labels. */
  top: number;
  left: number;
  gapX: number;
  gapY: number;
  padX: number;
  padY: number;
  barH: number;
  font: LabelFonts;
};

const SMALL: LabelFonts = { shop: 5.5, name: 7, variant: 6, price: 7.5, mrp: 5, code: 5 };
const MEDIUM: LabelFonts = { shop: 6, name: 8, variant: 6.5, price: 9, mrp: 6, code: 5.5 };
const LARGE: LabelFonts = { shop: 7, name: 9.5, variant: 7.5, price: 11, mrp: 7, code: 6.5 };

export const LABEL_TEMPLATES: LabelTemplate[] = [
  { id: "a4-65", name: "A4 sheet · 65 labels (38 × 21 mm)", hint: "Common 65-up A4 sticker sheet", pageW: 210, pageH: 297, cols: 5, rows: 13, w: 38.1, h: 21.2, top: 10.7, left: 9.75, gapX: 0, gapY: 0, padX: 1.5, padY: 1.2, barH: 6.5, font: SMALL },
  { id: "a4-40", name: "A4 sheet · 40 labels (52.5 × 29.7 mm)", hint: "40-up A4 sheet, no margins", pageW: 210, pageH: 297, cols: 4, rows: 10, w: 52.5, h: 29.7, top: 0, left: 0, gapX: 0, gapY: 0, padX: 2.5, padY: 2, barH: 9, font: LARGE },
  { id: "a4-24", name: "A4 sheet · 24 labels (63.5 × 33.9 mm)", hint: "24-up A4 sheet (L7159 type)", pageW: 210, pageH: 297, cols: 3, rows: 8, w: 63.5, h: 33.9, top: 12.9, left: 7.2, gapX: 2.5, gapY: 0, padX: 3, padY: 2.5, barH: 10, font: LARGE },
  { id: "roll-50x25", name: "Thermal roll · 50 × 25 mm", hint: "One label at a time, for a thermal label printer", pageW: 50, pageH: 25, cols: 1, rows: 1, w: 50, h: 25, top: 0, left: 0, gapX: 0, gapY: 0, padX: 2, padY: 1.5, barH: 7, font: MEDIUM },
  { id: "roll-38x25", name: "Thermal roll · 38 × 25 mm", hint: "Smaller thermal labels", pageW: 38, pageH: 25, cols: 1, rows: 1, w: 38, h: 25, top: 0, left: 0, gapX: 0, gapY: 0, padX: 1.5, padY: 1.5, barH: 7, font: SMALL },
  { id: "roll-2x38x25", name: "Thermal roll · 2 across, 38 × 25 mm", hint: "Two labels side by side on an 80 mm roll", pageW: 80, pageH: 25, cols: 2, rows: 1, w: 38, h: 25, top: 0, left: 1, gapX: 2, gapY: 0, padX: 1.5, padY: 1.5, barH: 7, font: SMALL },
];

export const DEFAULT_TEMPLATE = LABEL_TEMPLATES[0];
export const perPage = (t: LabelTemplate) => t.cols * t.rows;
export const templateById = (id: string | null | undefined) => LABEL_TEMPLATES.find((t) => t.id === id) ?? DEFAULT_TEMPLATE;

/** Print and preview CSS for a template. @page is what the printer uses. */
export function labelCss(t: LabelTemplate): string {
  const f = t.font;
  return `
    @page { size: ${t.pageW}mm ${t.pageH}mm; margin: 0; }
    .lbl-sheet { width: ${t.pageW}mm; height: ${t.pageH}mm; box-sizing: border-box; padding: ${t.top}mm 0 0 ${t.left}mm;
      display: grid; grid-template-columns: repeat(${t.cols}, ${t.w}mm); grid-auto-rows: ${t.h}mm;
      column-gap: ${t.gapX}mm; row-gap: ${t.gapY}mm; overflow: hidden; page-break-after: always; break-after: page; }
    .lbl-sheet:last-child { page-break-after: auto; break-after: auto; }
    .lbl { width: ${t.w}mm; height: ${t.h}mm; overflow: hidden; padding: ${t.padY}mm ${t.padX}mm; box-sizing: border-box;
      font-family: Arial, sans-serif; color: #000; display: flex; flex-direction: column; justify-content: space-between; }
    .lbl .top, .lbl .vrow { display: flex; justify-content: space-between; align-items: baseline; gap: 1mm; }
    .lbl .shop { font-size: ${f.shop}pt; letter-spacing: .3px; }
    .lbl .price { font-size: ${f.price}pt; font-weight: 700; white-space: nowrap; }
    .lbl .pname { font-size: ${f.name}pt; font-weight: 700; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lbl .vname { font-size: ${f.variant}pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lbl .mrp { font-size: ${f.mrp}pt; text-decoration: line-through; white-space: nowrap; }
    .lbl svg { width: ${(t.w - 2 * t.padX).toFixed(1)}mm; height: ${t.barH}mm; display: block; margin: 0 auto; }
    .lbl .code { font-size: ${f.code}pt; text-align: center; letter-spacing: .3px; }`;
}
