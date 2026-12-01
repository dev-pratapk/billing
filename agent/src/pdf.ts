/** The same bill PDF the app makes (shared code: src/lib/bill-pdf/render.ts). */
import { renderBillPdf } from "@/lib/bill-pdf/render";
import type { BillDocument } from "@/lib/bill-pdf/types";

export function billPdf(doc: BillDocument, size: "a4" | "thermal80"): Uint8Array {
  return new Uint8Array(renderBillPdf(doc, size).output("arraybuffer"));
}
