/** Everything a bill document shows. Built on the server, rendered in the browser (PDF) or on screen (print). */
export type BillDocument = {
  invoiceId: string;
  invoiceNo: string;
  invoiceDate: string; // ISO
  status: "paid" | "cancelled";
  shop: {
    name: string;
    address: string | null;
    phone1: string | null;
    phone2: string | null;
    footer: string | null;
  };
  customer: { name: string | null; phone: string | null } | null;
  items: {
    name: string;
    mrp: string | null; // "1200.00"
    qty: number;
    rate: string;
    discountAmount: string;
    lineTotal: string;
  }[];
  subtotal: string;
  billDiscountAmount: string;
  roundOff: string;
  grandTotal: string;
  saved: string;
  paymentMode: "cash" | "upi" | "card" | "mixed";
  /** Split payment parts in paise (ADR 0017); printed as "Cash Rs.500 + UPI Rs.700". */
  payments?: { mode: "cash" | "upi" | "card"; amount: number }[];
  shareToken: string | null;
  pdfKey: string | null;
  whatsappTemplate: string;
  /** Shop logo as a data URL (PNG/JPEG), added by prepareBill for the PDF. Absent = no logo. */
  logo?: string | null;
};
