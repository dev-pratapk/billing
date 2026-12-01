import { getCloudflareContext } from "@opennextjs/cloudflare";
import { findBillByShareToken } from "@/lib/billing/document";

export const dynamic = "force-dynamic";

const TOKEN = /^[a-f0-9]{64}$/;

const plain = (text: string, status: number) =>
  new Response(text, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex, nofollow" },
  });

/**
 * Public bill link sent to customers (ADR 0006). No login. The token is random and unguessable.
 * Streams the stored PDF from R2. Cancelled bills and unknown tokens get a plain message.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return plain("Bill not found.", 404);

  const bill = await findBillByShareToken(token);
  if (!bill) return plain("Bill not found.", 404);
  if (bill.status !== "paid") return plain("This bill was cancelled.", 410);
  if (!bill.pdfKey) return plain("This bill is not ready yet. Please ask the shop for a copy.", 404);

  const { env } = await getCloudflareContext({ async: true });
  const object = await env.FILES.get(bill.pdfKey);
  if (!object) return plain("Bill not found.", 404);

  return new Response(object.body, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${bill.invoiceNo}.pdf"`,
      "cache-control": "private, max-age=3600",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
