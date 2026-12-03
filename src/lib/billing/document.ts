import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { DEFAULT_WHATSAPP_TEMPLATE, getShopSettings } from "@/lib/shop/settings";

const { invoices, invoiceItems, invoicePayments, customers } = schema;

/** Everything needed to draw one bill, for the PDF, the print view and the WhatsApp message. */
export async function getBillDocument(invoiceId: string): Promise<BillDocument | null> {
  const db = getDb();
  const [inv] = await db
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      invoiceDate: invoices.invoiceDate,
      status: invoices.status,
      subtotal: invoices.subtotal,
      billDiscountAmount: invoices.billDiscountAmount,
      roundOff: invoices.roundOff,
      grandTotal: invoices.grandTotal,
      paymentMode: invoices.paymentMode,
      shareToken: invoices.shareToken,
      pdfKey: invoices.pdfKey,
      customerName: customers.name,
      customerPhone: customers.phone,
      staff: schema.user.name,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(schema.user, eq(schema.user.id, invoices.createdBy))
    .where(eq(invoices.id, invoiceId))
    .limit(1);
  if (!inv) return null;

  const items = await db
    .select()
    .from(invoiceItems)
    .where(eq(invoiceItems.invoiceId, invoiceId))
    .orderBy(asc(invoiceItems.id));

  const [shop, pays] = await Promise.all([
    getShopSettings(),
    db.select({ mode: invoicePayments.mode, amount: invoicePayments.amount }).from(invoicePayments).where(eq(invoicePayments.invoiceId, invoiceId)),
  ]);
  const order = ["cash", "upi", "card"];
  const saved = items.reduce((sum, it) => {
    const mrpDiff = it.mrp !== null && Number(it.mrp) > Number(it.rate) ? (Number(it.mrp) - Number(it.rate)) * it.qty : 0;
    return sum + mrpDiff + Number(it.discountAmount);
  }, 0) + Number(inv.billDiscountAmount);

  return {
    invoiceId: inv.id,
    invoiceNo: inv.invoiceNo,
    invoiceDate: inv.invoiceDate.toISOString(),
    status: inv.status as "paid" | "cancelled",
    shop: {
      name: shop.shopName ?? "VGR Boutique",
      address: shop.address,
      phone1: shop.phone1,
      phone2: shop.phone2,
      footer: shop.billFooter,
      tagline: shop.billTagline,
    },
    customer: inv.customerName || inv.customerPhone ? { name: inv.customerName, phone: inv.customerPhone } : null,
    items: items.map((it) => ({
      name: it.itemName,
      mrp: it.mrp,
      qty: it.qty,
      rate: it.rate,
      discountAmount: it.discountAmount,
      lineTotal: it.lineTotal,
    })),
    subtotal: inv.subtotal,
    billDiscountAmount: inv.billDiscountAmount,
    roundOff: inv.roundOff,
    grandTotal: inv.grandTotal,
    saved: saved.toFixed(2),
    paymentMode: inv.paymentMode as BillDocument["paymentMode"],
    // First name only on the receipt ("By Priya")
    staff: inv.staff?.trim().split(/\s+/)[0] ?? null,
    payments: pays
      .sort((a, b) => order.indexOf(a.mode) - order.indexOf(b.mode))
      .map((p) => ({ mode: p.mode as "cash" | "upi" | "card", amount: Math.round(Number(p.amount) * 100) })),
    shareToken: inv.shareToken,
    pdfKey: inv.pdfKey,
    whatsappTemplate: shop.whatsappTemplate ?? DEFAULT_WHATSAPP_TEMPLATE,
  };
}

/** The bill row by its public token (for /b/[token]). */
export async function findBillByShareToken(token: string) {
  const [row] = await getDb()
    .select({ id: invoices.id, invoiceNo: invoices.invoiceNo, status: invoices.status, pdfKey: invoices.pdfKey })
    .from(invoices)
    .where(and(eq(invoices.shareToken, token)))
    .limit(1);
  return row ?? null;
}
