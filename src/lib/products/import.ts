/**
 * Product import from Excel/CSV (Phase 8, P8-01). Pure functions: used in the browser (preview)
 * and on the server (the real check before saving). One row per size/colour; rows with the same
 * product name (ignoring case) make one product.
 */

export const IMPORT_MAX_ROWS = 2000;

/** Template columns, in order. "*" = required. */
export const IMPORT_COLUMNS = [
  "Product name*",
  "Category",
  "Description",
  "Colour",
  "Size",
  "Selling price*",
  "MRP",
  "Cost price",
  "Opening stock",
  "Low-stock alert",
  "Barcode",
] as const;

type Key = "name" | "category" | "description" | "colour" | "size" | "price" | "mrp" | "cost" | "stock" | "low" | "barcode";

/** Header text people actually type → our field. */
const ALIASES: Record<Key, string[]> = {
  name: ["product name", "product", "name", "item", "item name"],
  category: ["category", "type"],
  description: ["description", "details"],
  colour: ["colour", "color"],
  size: ["size"],
  price: ["selling price", "price", "rate", "sale price"],
  mrp: ["mrp"],
  cost: ["cost price", "cost", "purchase price"],
  stock: ["opening stock", "stock", "qty", "quantity"],
  low: ["low-stock alert", "low stock alert", "low stock", "alert"],
  barcode: ["barcode", "ean", "item barcode"],
};

export type ImportRow = { line: number } & Record<Key, string>;

export type ImportProduct = {
  name: string;
  category: string | null;
  description: string | null;
  lines: number[];
  variants: {
    size: string | null;
    color: string | null;
    sellingPrice: number;
    mrp: number | null;
    costPrice: number | null;
    openingStock: number;
    lowStockThreshold: number | null;
    barcode: string | null;
  }[];
  /** Plain reasons; a product with any problem is not imported. */
  problems: string[];
};

/** Reads CSV text (Excel "CSV UTF-8" or plain), handling quotes, commas in quotes and a BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const sep = (src.split(/\r?\n/, 1)[0].match(/;/g)?.length ?? 0) > (src.split(/\r?\n/, 1)[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const norm = (h: string) => h.toLowerCase().replace(/[*₹()]/g, "").replace(/\s+/g, " ").trim();

/**
 * Finds the header row and turns the table into rows. Returns a plain error when the file has no
 * product name or selling price column.
 */
export function tableToRows(table: unknown[][]): { ok: true; rows: ImportRow[] } | { ok: false; error: string } {
  const text = table.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c))));
  const headerIndex = text.findIndex((r) => {
    const h = r.map(norm);
    return ALIASES.name.some((a) => h.includes(a)) && ALIASES.price.some((a) => h.includes(a));
  });
  if (headerIndex < 0) {
    return { ok: false, error: "The file needs a header row with at least 'Product name' and 'Selling price'. Download the template to see the columns." };
  }
  const header = text[headerIndex].map(norm);
  const col = {} as Record<Key, number>;
  for (const key of Object.keys(ALIASES) as Key[]) col[key] = header.findIndex((h) => ALIASES[key].includes(h));
  const rows: ImportRow[] = [];
  for (let i = headerIndex + 1; i < text.length; i++) {
    const r = text[i];
    if (r.every((c) => c.trim() === "")) continue;
    const get = (k: Key) => (col[k] >= 0 ? (r[col[k]] ?? "").trim() : "");
    rows.push({
      line: i + 1,
      name: get("name"),
      category: get("category"),
      description: get("description"),
      colour: get("colour"),
      size: get("size"),
      price: get("price"),
      mrp: get("mrp"),
      cost: get("cost"),
      stock: get("stock"),
      low: get("low"),
      barcode: get("barcode"),
    });
  }
  if (rows.length === 0) return { ok: false, error: "The file has a header row but no products under it." };
  if (rows.length > IMPORT_MAX_ROWS) return { ok: false, error: `Up to ${IMPORT_MAX_ROWS} rows at a time. Split the file and import in parts.` };
  return { ok: true, rows };
}

/** "₹1,200.50" / "1200" → 1200.5; "" → null; bad → NaN. */
function money(v: string): number | null {
  const t = v.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (t === "") return null;
  return /^\d{1,7}(\.\d{1,2})?$/.test(t) ? Number(t) : Number.NaN;
}
function whole(v: string): number | null {
  const t = v.replace(/[,\s]/g, "");
  if (t === "") return null;
  return /^\d{1,6}$/.test(t) ? Number(t) : Number.NaN;
}

/**
 * Checks rows and groups them into products. `existingNames` (lower-case) and `usedBarcodes`
 * (upper-case) come from the database on the server; the browser passes empty sets.
 */
export function buildImport(rows: ImportRow[], existingNames = new Set<string>(), usedBarcodes = new Set<string>()): ImportProduct[] {
  const byName = new Map<string, ImportProduct>();
  const seenBarcodes = new Map<string, number>();
  for (const r of rows) {
    const name = r.name.trim();
    const key = name.toLowerCase();
    const label = `Row ${r.line}`;
    if (!name) {
      const orphan: ImportProduct = { name: `(no name, row ${r.line})`, category: null, description: null, lines: [r.line], variants: [], problems: [`${label}: product name is empty`] };
      byName.set(`#${r.line}`, orphan);
      continue;
    }
    let p = byName.get(key);
    if (!p) {
      p = { name, category: r.category || null, description: r.description || null, lines: [], variants: [], problems: [] };
      if (existingNames.has(key)) p.problems.push(`A product named "${name}" already exists. Add its sizes/colours from its page.`);
      if (name.length > 120) p.problems.push(`${label}: name is longer than 120 characters`);
      byName.set(key, p);
    }
    p.lines.push(r.line);
    p.category ??= r.category || null;
    p.description ??= r.description || null;

    const price = money(r.price);
    const mrp = money(r.mrp);
    const cost = money(r.cost);
    const stock = whole(r.stock);
    const low = whole(r.low);
    if (price === null) p.problems.push(`${label}: selling price is empty`);
    else if (Number.isNaN(price)) p.problems.push(`${label}: selling price "${r.price}" is not a number`);
    if (Number.isNaN(mrp ?? 0)) p.problems.push(`${label}: MRP "${r.mrp}" is not a number`);
    if (Number.isNaN(cost ?? 0)) p.problems.push(`${label}: cost price "${r.cost}" is not a number`);
    if (Number.isNaN(stock ?? 0)) p.problems.push(`${label}: opening stock "${r.stock}" must be a whole number`);
    if (Number.isNaN(low ?? 0)) p.problems.push(`${label}: low-stock alert "${r.low}" must be a whole number`);

    const barcode = r.barcode.trim() || null;
    if (barcode) {
      const up = barcode.toUpperCase();
      if (!/^[A-Za-z0-9._/-]{1,40}$/.test(barcode)) p.problems.push(`${label}: barcode "${barcode}" has spaces or odd characters`);
      else if (usedBarcodes.has(up)) p.problems.push(`${label}: barcode ${barcode} is already used by another item`);
      else if (seenBarcodes.has(up)) p.problems.push(`${label}: barcode ${barcode} is also on row ${seenBarcodes.get(up)}`);
      seenBarcodes.set(up, r.line);
    }
    const size = r.size || null;
    const color = r.colour || null;
    const dup = p.variants.find((v) => (v.size ?? "").toLowerCase() === (size ?? "").toLowerCase() && (v.color ?? "").toLowerCase() === (color ?? "").toLowerCase());
    if (dup) p.problems.push(`${label}: same colour and size twice for "${name}"`);
    p.variants.push({
      size,
      color,
      sellingPrice: price ?? 0,
      mrp: Number.isNaN(mrp ?? 0) ? null : mrp,
      costPrice: Number.isNaN(cost ?? 0) ? null : cost,
      openingStock: stock !== null && !Number.isNaN(stock) ? stock : 0,
      lowStockThreshold: low !== null && !Number.isNaN(low) ? low : null,
      barcode,
    });
  }
  return [...byName.values()];
}

/** The template as CSV text (opens in Excel). */
export function templateCsv(): string {
  const rows = [
    IMPORT_COLUMNS.join(","),
    "Kanchi Silk Saree,Saree,Pure silk with zari border,Maroon,,4500,5200,3200,4,2,",
    "Kanchi Silk Saree,Saree,,Green,,4500,5200,3200,3,2,",
    "Cotton Kurti,Kurti,,Yellow,M,650,799,400,10,,",
    "Cotton Kurti,Kurti,,Yellow,L,650,799,400,8,,",
    "Hair Scrunchie Set,Scrunchie,,Mixed,,199,,90,25,,8901234567890",
  ];
  return "﻿" + rows.join("\r\n") + "\r\n";
}
