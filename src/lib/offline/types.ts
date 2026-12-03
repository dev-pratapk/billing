import { z } from "zod";

/**
 * Offline billing data shared by the laptop (browser) and the server (ADR 0007).
 * Money is integer paise everywhere here; percent discounts are hundredths of a percent.
 */

const paise = z.number().int().min(0).max(1_000_000_000);
const discountType = z.enum(["amount", "percent"]).nullable();

export const offlineLine = z.object({
  variantId: z.uuid().nullable(),
  itemName: z.string().trim().min(1).max(120),
  mrp: paise.nullable(),
  qty: z.number().int().min(1).max(9999),
  rate: paise,
  discountType,
  discountValue: z.number().int().min(0).max(1_000_000_000),
  /** Selling price in the laptop copy when the bill was made (null for custom items). */
  snapshotPrice: paise.nullable(),
  /** What the laptop calculated, so the server can see what was charged. */
  discountAmount: paise,
  lineTotal: paise,
});

export const offlineBill = z.object({
  clientId: z.uuid(),
  deviceId: z.uuid(),
  seq: z.number().int().min(1),
  invoiceNo: z.string().max(40),
  /** When the bill was made on the laptop (ISO). */
  createdAt: z.iso.datetime({ offset: true }),
  userId: z.string().max(100).nullable(),
  customer: z.object({ phone: z.string().regex(/^[0-9]{10}$/), name: z.string().trim().max(80).nullable() }).nullable(),
  items: z.array(offlineLine).min(1).max(200),
  billDiscountType: discountType,
  billDiscountValue: z.number().int().min(0).max(1_000_000_000),
  paymentMode: z.enum(["cash", "upi", "card", "mixed"]),
  /** Split payment in paise (paymentMode "mixed", ADR 0017). */
  payments: z.array(z.object({ mode: z.enum(["cash", "upi", "card"]), amount: z.number().int().min(1).max(1_000_000_000) })).max(3).optional(),
  /** Send on WhatsApp once synced (printing happened on the laptop). ADR 0018. */
  send: z.object({ whatsapp: z.boolean() }).optional(),
  subtotal: paise,
  billDiscountAmount: paise,
  roundOff: z.number().int().min(-100).max(100),
  grandTotal: paise,
});

export type OfflineLine = z.infer<typeof offlineLine>;
export type OfflineBill = z.infer<typeof offlineBill>;

/** Answer from POST /api/offline/sync. `permanent` errors will never succeed on retry. */
export type SyncAnswer =
  | { ok: true; invoiceId: string; invoiceNo: string; duplicate: boolean; needsReview: boolean }
  | { ok: false; error: string; permanent: boolean };

export type NumberBlock = { blockId: string; prefix: string; fromSeq: number; toSeq: number };

/** The laptop's copy of what billing needs (GET /api/offline/snapshot). */
export type Snapshot = {
  takenAt: string; // ISO
  user: { id: string; name: string; role: string };
  shop: {
    name: string;
    address: string | null;
    phone1: string | null;
    phone2: string | null;
    footer: string | null;
    tagline?: string | null;
    whatsappTemplate: string;
    logo: string | null;
  };
  variants: {
    id: string;
    productName: string;
    size: string | null;
    color: string | null;
    sku: string;
    barcode: string;
    mrp: number | null; // paise
    sellingPrice: number; // paise
    stockQty: number;
  }[];
  customers: { phone: string; name: string | null; billCount: number; totalSpent: number; lastVisit: string | null }[];
};

/** The bill number text for a reserved number, same format as create_invoice. */
export function formatInvoiceNo(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(4, "0")}`;
}
