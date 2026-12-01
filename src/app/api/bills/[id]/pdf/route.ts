import { MAX_PDF_BYTES, storeBillPdf } from "@/lib/bill-pdf/store";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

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
  if (length > MAX_PDF_BYTES) return Response.json({ ok: false, error: "The PDF is too large." }, { status: 413 });

  const res = await storeBillPdf(id, new Uint8Array(await request.arrayBuffer()));
  if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: res.status });
  return Response.json({ ok: true, key: res.key });
}
