import { markWhatsAppSent, prepareBill } from "@/app/(app)/_actions/billing";
import { uploadBillPdf } from "./client";
import { billFileName } from "./names";
import { fillTemplate, waLink } from "./whatsapp";

export type SendResult = { ok: true; pdfStored: true } | { ok: false; error: string } | { ok: "cancelled" };

/**
 * Sends one bill on WhatsApp from the browser: makes the A4 PDF, stores it (for the bill link)
 * if it isn't stored yet, then opens the phone's share sheet with the PDF, or wa.me with the
 * message and link on a laptop. Records that it was sent.
 * The PDF library loads only when this runs, so it stays out of the page's first load.
 */
export async function sendBillOnWhatsApp(opts: {
  invoiceId: string;
  customerPhone: string | null;
  pdfStored: boolean;
}): Promise<SendResult> {
  const res = await prepareBill(opts.invoiceId);
  if (!res.ok) return { ok: false, error: res.error };
  const doc = res.doc;
  const { renderBillPdf } = await import("./render");
  const a4 = renderBillPdf(doc, "a4").output("blob");
  if (!opts.pdfStored) {
    const up = await uploadBillPdf(opts.invoiceId, a4);
    if (!up.ok) return { ok: false, error: up.error };
  }
  if (!doc.shareToken) return { ok: false, error: "This bill has no link yet." };
  const message = fillTemplate(doc.whatsappTemplate, {
    name: doc.customer?.name ?? null,
    invoiceNo: doc.invoiceNo,
    grandTotal: doc.grandTotal,
    billLink: `${window.location.origin}/b/${doc.shareToken}`,
  });
  const file = new File([a4], billFileName(doc.invoiceNo, doc.customer?.name), { type: "application/pdf" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  try {
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], text: message, title: doc.invoiceNo });
    } else {
      const link = waLink(opts.customerPhone ?? doc.customer?.phone ?? null, message);
      if (!link) return { ok: false, error: "This customer has no valid phone number." };
      window.open(link, "_blank", "noopener");
    }
    await markWhatsAppSent(opts.invoiceId);
    return { ok: true, pdfStored: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return { ok: "cancelled" };
    return { ok: false, error: "Could not open WhatsApp." };
  }
}
