/**
 * WhatsApp helpers (PLAN.md section 8, Phase 1 one-tap).
 * Messages use the template from Settings; placeholders are filled here.
 */

export type MessageValues = {
  name: string | null;
  invoiceNo: string;
  grandTotal: string; // "2160.00"
  billLink: string;
};

/** Fills {name}, {invoice_no}, {grand_total}, {bill_link}. Unknown braces are left alone. */
export function fillTemplate(template: string, v: MessageValues): string {
  const amount = Number(v.grandTotal).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  return template
    .replaceAll("{name}", v.name?.trim() || "there")
    .replaceAll("{invoice_no}", v.invoiceNo)
    .replaceAll("{grand_total}", amount)
    .replaceAll("{bill_link}", v.billLink);
}

/** A 10-digit Indian mobile → wa.me number "91XXXXXXXXXX". Null when it is not a valid mobile. */
export function waNumber(tenDigits: string | null | undefined): string | null {
  const d = (tenDigits ?? "").replace(/\D/g, "");
  return /^\d{10}$/.test(d) ? `91${d}` : null;
}

/** https://wa.me/91XXXXXXXXXX?text=… */
export function waLink(tenDigits: string | null | undefined, message: string): string | null {
  const n = waNumber(tenDigits);
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`;
}
