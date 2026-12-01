import "server-only";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb, schema } from "@/db";
import { billPdfKey } from "./names";

export const MAX_PDF_BYTES = 3 * 1024 * 1024;

/**
 * Stores a bill PDF in R2 and records its key on the bill (used by the public bill link).
 * Checks size, the %PDF header and that the bill is paid.
 */
export async function storeBillPdf(invoiceId: string, bytes: Uint8Array): Promise<{ ok: true; key: string } | { ok: false; error: string; status: number }> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_BYTES) return { ok: false, error: "The PDF is empty or too large.", status: 400 };
  if (String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") return { ok: false, error: "That is not a PDF.", status: 400 };
  const db = getDb();
  const [inv] = await db
    .select({ invoiceNo: schema.invoices.invoiceNo, invoiceDate: schema.invoices.invoiceDate, status: schema.invoices.status })
    .from(schema.invoices)
    .where(eq(schema.invoices.id, invoiceId))
    .limit(1);
  if (!inv) return { ok: false, error: "Bill not found.", status: 404 };
  if (inv.status !== "paid") return { ok: false, error: "Cancelled bills have no PDF.", status: 409 };
  const key = billPdfKey(inv.invoiceNo, inv.invoiceDate.toISOString());
  const { env } = await getCloudflareContext({ async: true });
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });
  await db.update(schema.invoices).set({ pdfKey: key }).where(eq(schema.invoices.id, invoiceId));
  return { ok: true, key };
}
