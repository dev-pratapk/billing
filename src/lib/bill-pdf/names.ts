/** "Priya Sharma" → "Priya_Sharma"; removes anything unsafe in a file name. */
export function safeNamePart(name: string | null | undefined): string {
  const cleaned = (name ?? "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ]+/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 40);
  return cleaned || "Customer";
}

/** The file name the owner and customer see: VGR-0001_CustomerName.pdf (PLAN.md section 7). */
export function billFileName(invoiceNo: string, customerName: string | null | undefined): string {
  return `${invoiceNo}_${safeNamePart(customerName)}.pdf`;
}

/** R2 key for a bill's PDF: bills/2026/VGR-0001.pdf (year from the bill date, Asia/Kolkata). */
export function billPdfKey(invoiceNo: string, invoiceDateIso: string): string {
  const year = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(
    new Date(invoiceDateIso),
  );
  return `bills/${year}/${invoiceNo}.pdf`;
}
