/**
 * WhatsApp helpers (PLAN.md section 8, Phase 1 one-tap).
 * Messages use the template from Settings; placeholders are filled here.
 */

/** The standard message (WhatsApp *bold*, emojis). Shown in Settings; shops can change it. */
export const DEFAULT_WHATSAPP_TEMPLATE =
  "✨ *{shop}* ✨\n\nHi {name} 🙏\nThank you for shopping with us!\n\n🧾 *Bill {invoice_no}*\n📅 {date}\n\n{items}\n\n💰 *Total: ₹{grand_total}*\n{saved}\n\n📄 *View or download your bill:*\n{bill_link}\n\nSee you again soon! 💐";

/** The message used before Phase 8: shops that never changed it get the new one (migration 0020). */
export const OLD_DEFAULT_WHATSAPP_TEMPLATE =
  "Hi {name}, thank you for shopping at VGR Boutique!\nBill No: {invoice_no} | Amount: ₹{grand_total}\nView your bill: {bill_link}";


export type MessageValues = {
  name: string | null;
  invoiceNo: string;
  grandTotal: string; // "2160.00"
  billLink: string;
};

/** Optional extras for a richer message: {shop}, {date}, {items}, {saved}. */
export type MessageExtras = {
  shop?: string;
  /** ISO date of the bill */
  date?: string;
  items?: { name: string; qty: number; lineTotal: string }[];
  /** Rupees saved (MRP and discounts), "0.00" when none */
  saved?: string;
};

const rupees = (v: string | number) => Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const MAX_ITEM_LINES = 8;

/**
 * Fills {name}, {invoice_no}, {grand_total}, {bill_link}, and when given {shop}, {date}, {items},
 * {saved}. A line that held only a placeholder that came out empty (e.g. {saved} with no saving)
 * is dropped. Unknown braces are left alone.
 */
export function fillTemplate(template: string, v: MessageValues & MessageExtras): string {
  const items = v.items ?? [];
  const itemLines = items.slice(0, MAX_ITEM_LINES).map((i) => `• ${i.name} × ${i.qty} — ₹${rupees(i.lineTotal)}`);
  if (items.length > MAX_ITEM_LINES) {
    const more = items.length - MAX_ITEM_LINES;
    itemLines.push(`• and ${more} more item${more === 1 ? "" : "s"}`);
  }
  const values: Record<string, string> = {
    "{name}": v.name?.trim() || "there",
    "{invoice_no}": v.invoiceNo,
    "{grand_total}": rupees(v.grandTotal),
    "{bill_link}": v.billLink,
    "{shop}": v.shop ?? "",
    "{date}": v.date ? when.format(new Date(v.date)).replace(/\b(AM|PM)\b/, (m) => m.toLowerCase()) : "",
    "{items}": itemLines.join("\n"),
    "{saved}": v.saved && Number(v.saved) > 0 ? `🎉 You saved ₹${rupees(v.saved)}!` : "",
  };
  return template
    .split("\n")
    .flatMap((line) => {
      let out = line;
      for (const [k, val] of Object.entries(values)) out = out.replaceAll(k, val);
      // A line that only had placeholders which came out empty goes away
      return out.trim() === "" && line.trim() !== "" ? [] : [out];
    })
    .join("\n");
}

/** The message for a bill, from its document (used by the WhatsApp sender and manual send). */
export function billMessage(
  doc: {
    whatsappTemplate: string;
    invoiceNo: string;
    invoiceDate: string;
    grandTotal: string;
    saved: string;
    shop: { name: string };
    customer: { name: string | null } | null;
    items: { name: string; qty: number; lineTotal: string }[];
  },
  billLink: string,
): string {
  return fillTemplate(doc.whatsappTemplate, {
    name: doc.customer?.name ?? null,
    invoiceNo: doc.invoiceNo,
    grandTotal: doc.grandTotal,
    billLink,
    shop: doc.shop.name,
    date: doc.invoiceDate,
    items: doc.items,
    saved: doc.saved,
  });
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
