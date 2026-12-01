import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb, schema } from "@/db";
import { billPdfKey } from "@/lib/bill-pdf/names";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Stores the bill PDF (rendered in the browser) in R2 and records its key on the bill.
 * The body is the PDF itself. Only a signed-in user can upload, and only for a bill that exists and is paid.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ ok: false, error: "Bill not found." }, { status: 404 });

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES) return Response.json({ ok: false, error: "The PDF is too large." }, { status: 413 });

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
    return Response.json({ ok: false, error: "The PDF is empty or too large." }, { status: 400 });
  }
  // Every PDF starts with %PDF
  if (String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") {
    return Response.json({ ok: false, error: "That is not a PDF." }, { status: 400 });
  }

  const db = getDb();
  const [inv] = await db
    .select({ invoiceNo: schema.invoices.invoiceNo, invoiceDate: schema.invoices.invoiceDate, status: schema.invoices.status })
    .from(schema.invoices)
    .where(eq(schema.invoices.id, id))
    .limit(1);
  if (!inv) return Response.json({ ok: false, error: "Bill not found." }, { status: 404 });
  if (inv.status !== "paid") return Response.json({ ok: false, error: "Cancelled bills have no PDF." }, { status: 409 });

  const key = billPdfKey(inv.invoiceNo, inv.invoiceDate.toISOString());
  const { env } = await getCloudflareContext({ async: true });
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });
  await db.update(schema.invoices).set({ pdfKey: key }).where(eq(schema.invoices.id, id));

  return Response.json({ ok: true, key });
}
