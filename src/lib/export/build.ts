import "server-only";
import { asc, eq, gte, lte, and } from "drizzle-orm";
import { zipSync, strToU8 } from "fflate";
import { getDb, schema } from "@/db";
import { istDayEnd, istDayStart } from "@/lib/billing/dates";
import { toCsv } from "./csv";

const { invoices, invoiceItems, customers, products, productVariants, categories, stockMovements, settings, returns, returnItems } = schema;
const IST = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Date range from query text; defaults to the last 30 days when missing. */
export function range(from?: string | null, to?: string | null) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const f = from && DAY.test(from) ? from : today.slice(0, 8) + "01";
  const t = to && DAY.test(to) ? to : today;
  const start = istDayStart(f);
  const end = istDayEnd(t);
  if (!start || !end || start > end) return null;
  return { from: f, to: t, start, end };
}

export async function billsCsv(r: { from: string; to: string; start: Date; end: Date }) {
  const rows = await getDb()
    .select({
      invoiceNo: invoices.invoiceNo,
      date: invoices.invoiceDate,
      status: invoices.status,
      customerName: customers.name,
      customerPhone: customers.phone,
      subtotal: invoices.subtotal,
      billDiscount: invoices.billDiscountAmount,
      roundOff: invoices.roundOff,
      grandTotal: invoices.grandTotal,
      paymentMode: invoices.paymentMode,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(gte(invoices.invoiceDate, r.start), lte(invoices.invoiceDate, r.end)))
    .orderBy(asc(invoices.invoiceDate));
  return toCsv(
    ["Bill no", "Date (IST)", "Status", "Customer", "Phone", "Subtotal", "Bill discount", "Round off", "Grand total", "Payment"],
    rows.map((b) => [b.invoiceNo, IST.format(b.date), b.status, b.customerName ?? "", b.customerPhone ?? "", b.subtotal, b.billDiscount, b.roundOff, b.grandTotal, b.paymentMode]),
    [true, true, true, true, true, false, false, false, false, true],
  );
}

export async function itemsCsv(r: { start: Date; end: Date }) {
  const rows = await getDb()
    .select({
      invoiceNo: invoices.invoiceNo,
      date: invoices.invoiceDate,
      status: invoices.status,
      itemName: invoiceItems.itemName,
      sku: productVariants.sku,
      category: categories.name,
      qty: invoiceItems.qty,
      rate: invoiceItems.rate,
      discount: invoiceItems.discountAmount,
      lineTotal: invoiceItems.lineTotal,
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .leftJoin(productVariants, eq(productVariants.id, invoiceItems.variantId))
    .leftJoin(products, eq(products.id, productVariants.productId))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(gte(invoices.invoiceDate, r.start), lte(invoices.invoiceDate, r.end)))
    .orderBy(asc(invoices.invoiceDate));
  return toCsv(
    ["Bill no", "Date (IST)", "Status", "Item", "SKU", "Category", "Qty", "Rate", "Discount", "Line total"],
    rows.map((i) => [i.invoiceNo, IST.format(i.date), i.status, i.itemName, i.sku ?? "", i.category ?? "", i.qty, i.rate, i.discount, i.lineTotal]),
    [true, true, true, true, true, true, false, false, false, false],
  );
}

export async function stockCsv() {
  const rows = await getDb()
    .select({
      sku: productVariants.sku,
      product: products.name,
      category: categories.name,
      size: productVariants.size,
      color: productVariants.color,
      sellingPrice: productVariants.sellingPrice,
      stock: productVariants.stockQty,
      threshold: productVariants.lowStockThreshold,
      active: productVariants.isActive,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .orderBy(asc(products.name), asc(productVariants.sku));
  return toCsv(
    ["SKU", "Product", "Category", "Size", "Colour", "Selling price", "In stock", "Low-stock alert", "Selling"],
    rows.map((s) => [s.sku, s.product, s.category ?? "", s.size ?? "", s.color ?? "", s.sellingPrice, s.stock, s.threshold ?? "", s.active ? "yes" : "no"]),
    [true, true, true, true, true, false, false, false, true],
  );
}

/** One row per returned item, by the day the refund was given (ADR 0008). */
export async function returnsCsv(r: { start: Date; end: Date }) {
  const rows = await getDb()
    .select({
      date: returns.createdAt,
      invoiceNo: invoices.invoiceNo,
      customerName: customers.name,
      customerPhone: customers.phone,
      itemName: invoiceItems.itemName,
      sku: productVariants.sku,
      qty: returnItems.qty,
      refund: returnItems.refundAmount,
      refundMode: returns.refundMode,
      note: returns.note,
    })
    .from(returnItems)
    .innerJoin(returns, eq(returns.id, returnItems.returnId))
    .innerJoin(invoiceItems, eq(invoiceItems.id, returnItems.invoiceItemId))
    .innerJoin(invoices, eq(invoices.id, returns.invoiceId))
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(productVariants, eq(productVariants.id, invoiceItems.variantId))
    .where(and(gte(returns.createdAt, r.start), lte(returns.createdAt, r.end)))
    .orderBy(asc(returns.createdAt));
  return toCsv(
    ["Return date (IST)", "Bill no", "Customer", "Phone", "Item", "SKU", "Qty", "Refund", "Refund mode", "Reason"],
    rows.map((x) => [IST.format(x.date), x.invoiceNo, x.customerName ?? "", x.customerPhone ?? "", x.itemName, x.sku ?? "", x.qty, x.refund, x.refundMode, x.note ?? ""]),
    [true, true, true, true, true, true, false, false, true, true],
  );
}

/** Everything the shop owns, one CSV per table, zipped. No login secrets (those are not in these tables). */
export async function backupZip(): Promise<Uint8Array> {
  const db = getDb();
  const [cats, prods, vars, custs, invs, items, moves, sets, rets, retItems] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.name)),
    db.select().from(products).orderBy(asc(products.name)),
    db.select().from(productVariants).orderBy(asc(productVariants.sku)),
    db.select().from(customers).orderBy(asc(customers.phone)),
    db.select().from(invoices).orderBy(asc(invoices.invoiceDate)),
    db.select().from(invoiceItems).orderBy(asc(invoiceItems.id)),
    db.select().from(stockMovements).orderBy(asc(stockMovements.createdAt)),
    db.select().from(settings),
    db.select().from(returns).orderBy(asc(returns.createdAt)),
    db.select().from(returnItems).orderBy(asc(returnItems.id)),
  ]);
  const ts = (d: Date | null) => (d ? d.toISOString() : "");
  const files: Record<string, Uint8Array> = {
    "README.txt": strToU8(
      [
        "VGR Boutique backup",
        `Made: ${new Date().toISOString()}`,
        "",
        "One CSV per table. Money is in rupees with 2 decimals. Dates are UTC ISO timestamps.",
        "Bills are never deleted: cancelled bills have status = cancelled.",
        "Returns and their items are in returns.csv and return_items.csv; refunds are in rupees.",
        "Login passwords and sessions are not included.",
      ].join("\n"),
    ),
    "categories.csv": strToU8(toCsv(["id", "name"], cats.map((c) => [c.id, c.name]))),
    "products.csv": strToU8(toCsv(["id", "name", "category_id", "description", "active", "created_at"], prods.map((p) => [p.id, p.name, p.categoryId ?? "", p.description ?? "", p.isActive, ts(p.createdAt)]))),
    "variants.csv": strToU8(toCsv(["id", "product_id", "size", "colour", "sku", "barcode", "mrp", "selling_price", "cost_price", "stock", "low_stock_alert", "active"], vars.map((v) => [v.id, v.productId, v.size ?? "", v.color ?? "", v.sku, v.barcode, v.mrp ?? "", v.sellingPrice, v.costPrice ?? "", v.stockQty, v.lowStockThreshold ?? "", v.isActive]))),
    "customers.csv": strToU8(toCsv(["id", "name", "phone", "address", "notes", "created_at"], custs.map((c) => [c.id, c.name ?? "", c.phone, c.address ?? "", c.notes ?? "", ts(c.createdAt)]))),
    "bills.csv": strToU8(toCsv(["id", "bill_no", "date", "customer_id", "subtotal", "bill_discount", "round_off", "grand_total", "payment", "status", "pdf_key"], invs.map((i) => [i.id, i.invoiceNo, ts(i.invoiceDate), i.customerId ?? "", i.subtotal, i.billDiscountAmount, i.roundOff, i.grandTotal, i.paymentMode, i.status, i.pdfKey ?? ""]))),
    "bill_items.csv": strToU8(toCsv(["id", "bill_id", "variant_id", "item", "mrp", "qty", "rate", "discount", "line_total"], items.map((i) => [i.id, i.invoiceId, i.variantId ?? "", i.itemName, i.mrp ?? "", i.qty, i.rate, i.discountAmount, i.lineTotal]))),
    "stock_movements.csv": strToU8(toCsv(["id", "variant_id", "type", "qty_change", "bill_id", "note", "created_at"], moves.map((m) => [m.id, m.variantId, m.type, m.qtyChange, m.refInvoiceId ?? "", m.note ?? "", ts(m.createdAt)]))),
    "returns.csv": strToU8(toCsv(["id", "bill_id", "created_at", "refund_amount", "refund_mode", "note"], rets.map((r) => [r.id, r.invoiceId, ts(r.createdAt), r.refundAmount, r.refundMode, r.note ?? ""]))),
    "return_items.csv": strToU8(toCsv(["id", "return_id", "bill_item_id", "qty", "refund_amount"], retItems.map((r) => [r.id, r.returnId, r.invoiceItemId, r.qty, r.refundAmount]))),
    "settings.csv": strToU8(toCsv(["shop_name", "address", "phone1", "phone2", "bill_prefix", "bill_footer", "low_stock_default"], sets.map((s) => [s.shopName ?? "", s.address ?? "", s.phone1 ?? "", s.phone2 ?? "", s.billPrefix, s.billFooter ?? "", s.lowStockDefault]))),
  };
  return zipSync(files, { level: 6 });
}


