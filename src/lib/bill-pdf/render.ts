import { paymentText } from "@/lib/billing/payments";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { BillDocument } from "./types";

/**
 * Bill PDF, PLAN.md section 7. Runs in the browser (keeps Worker CPU low).
 * The standard PDF fonts have no ₹ sign, so money is written as "Rs." (common on Indian bills).
 */

export type BillSize = "a4" | "thermal80";

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Indian digit grouping: 1234567 → "12,34,567". */
export function indianGroup(whole: string): string {
  if (whole.length <= 3) return whole;
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/** "2160.5" → "Rs. 2,160.50"; "0.00" → "Rs. 0.00"; "125000.25" → "Rs. 1,25,000.25". */
export function money(value: string | number): string {
  const n = typeof value === "number" ? value : Number(value);
  const neg = n < 0;
  const [whole, frac] = Math.abs(n).toFixed(2).split(".");
  return `${neg ? "-" : ""}Rs. ${indianGroup(whole)}.${frac}`;
}

/** Draws the logo inside a box, keeping its shape. Returns the drawn width and height (0 when none). */
function drawLogo(pdf: jsPDF, dataUrl: string | null | undefined, x: number, y: number, maxW: number, maxH: number, align: "left" | "center" = "left") {
  if (!dataUrl) return { w: 0, h: 0 };
  try {
    const props = pdf.getImageProperties(dataUrl);
    const scale = Math.min(maxW / props.width, maxH / props.height);
    const w = props.width * scale;
    const h = props.height * scale;
    pdf.addImage(dataUrl, props.fileType, align === "center" ? x - w / 2 : x, y, w, h);
    return { w, h };
  } catch {
    return { w: 0, h: 0 }; // a broken image never stops the bill
  }
}

function layoutA4(doc: BillDocument): jsPDF {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = 210;
  const left = 15;
  const right = pageW - 15;
  let y = 18;

  // Logo to the left of the shop name (up to 40 × 20 mm)
  const logo = drawLogo(pdf, doc.logo, left, 10, 40, 20);
  const textLeft = logo.w ? left + logo.w + 5 : left;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(20);
  pdf.setTextColor(122, 31, 61);
  pdf.text(doc.shop.name, textLeft, y);
  pdf.setTextColor(0);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  y += 6;
  if (doc.shop.address) {
    pdf.text(doc.shop.address, textLeft, y);
    y += 5;
  }
  const phones = [doc.shop.phone1, doc.shop.phone2].filter(Boolean).join(", ");
  if (phones) {
    pdf.text(`Phone: ${phones}`, textLeft, y);
    y += 5;
  }
  y = Math.max(y, logo.h ? 10 + logo.h + 2 : 0);

  pdf.setFontSize(11);
  pdf.setFont("helvetica", "bold");
  pdf.text(doc.status === "cancelled" ? `CANCELLED  ${doc.invoiceNo}` : `Bill ${doc.invoiceNo}`, right, 18, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(dateFmt.format(new Date(doc.invoiceDate)), right, 24, { align: "right" });
  pdf.text(`Payment: ${paymentText(doc.paymentMode, doc.payments, "Rs.")}`, right, 29, { align: "right" });

  y = Math.max(y, 36) + 2;
  pdf.setDrawColor(200);
  pdf.line(left, y, right, y);
  y += 6;
  pdf.setFontSize(10);
  if (doc.customer?.name || doc.customer?.phone) {
    pdf.text(`Customer: ${doc.customer.name ?? ""}`.trim(), left, y);
    if (doc.customer.phone) pdf.text(`Phone: ${doc.customer.phone}`, right, y, { align: "right" });
  } else {
    pdf.text("Customer: Walk-in", left, y);
  }
  y += 6;

  autoTable(pdf, {
    startY: y,
    margin: { left, right: pageW - right },
    head: [["#", "Item", "MRP", "Qty", "Rate", "Discount", "Amount"]],
    body: doc.items.map((it, i) => [
      String(i + 1),
      it.name,
      it.mrp && Number(it.mrp) > Number(it.rate) ? money(it.mrp) : "",
      String(it.qty),
      money(it.rate),
      Number(it.discountAmount) > 0 ? money(it.discountAmount) : "",
      money(it.lineTotal),
    ]),
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [122, 31, 61], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 8 },
      2: { halign: "right" },
      3: { halign: "center", cellWidth: 12 },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
    },
  });

  let ty = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  const labelX = right - 60;
  const row = (label: string, value: string, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(bold ? 12 : 10);
    pdf.text(label, labelX, ty);
    pdf.text(value, right, ty, { align: "right" });
    ty += bold ? 8 : 6;
  };
  row("Subtotal", money(doc.subtotal));
  if (Number(doc.billDiscountAmount) > 0) row("Bill discount", `- ${money(doc.billDiscountAmount)}`);
  if (Number(doc.roundOff) !== 0) row("Round off", money(doc.roundOff));
  row("Grand Total", money(doc.grandTotal), true);
  if (Number(doc.saved) > 0) {
    pdf.setTextColor(16, 110, 60);
    row("You saved", money(doc.saved));
    pdf.setTextColor(0);
  }

  ty = Math.max(ty + 10, 250);
  pdf.setDrawColor(200);
  pdf.line(left, ty - 4, right, ty - 4);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(doc.shop.footer || "Thank you! Visit again", pageW / 2, ty + 2, { align: "center" });
  return pdf;
}

function layoutThermal(doc: BillDocument): jsPDF {
  // Height depends on the number of lines: header + items + totals + footer.
  const LOGO_H = 14;
  const height = 100 + doc.items.length * 9 + (doc.shop.address ? 8 : 0) + (doc.logo ? LOGO_H + 2 : 0);
  const pdf = new jsPDF({ unit: "mm", format: [80, height] });
  const left = 4;
  const right = 76;
  let y = 8;

  // Logo centred at the top (up to 50 × 14 mm)
  const logo = drawLogo(pdf, doc.logo, 40, 3, 50, LOGO_H, "center");
  if (logo.h) y = 3 + logo.h + 5;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(12);
  pdf.text(doc.shop.name, 40, y, { align: "center" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  y += 4;
  if (doc.shop.address) {
    const lines = pdf.splitTextToSize(doc.shop.address, 70) as string[];
    pdf.text(lines, 40, y, { align: "center" });
    y += lines.length * 3.5;
  }
  const phones = [doc.shop.phone1, doc.shop.phone2].filter(Boolean).join(", ");
  if (phones) {
    pdf.text(phones, 40, y, { align: "center" });
    y += 4;
  }
  pdf.text(`${doc.status === "cancelled" ? "CANCELLED " : ""}${doc.invoiceNo}`, left, y + 1);
  pdf.text(dateFmt.format(new Date(doc.invoiceDate)), right, y + 1, { align: "right" });
  y += 4;
  if (doc.customer?.name || doc.customer?.phone) {
    pdf.text(`${doc.customer.name ?? ""} ${doc.customer.phone ?? ""}`.trim(), left, y + 1);
    y += 4;
  }

  autoTable(pdf, {
    startY: y + 1,
    margin: { left, right: 80 - right },
    tableWidth: right - left,
    head: [["Item", "Qty", "Amount"]],
    body: doc.items.map((it) => [it.name, String(it.qty), money(it.lineTotal).replace("Rs. ", "")]),
    styles: { fontSize: 7.5, cellPadding: 1, overflow: "linebreak" },
    headStyles: { fillColor: [255, 255, 255], textColor: 0, fontStyle: "bold" },
    columnStyles: { 1: { cellWidth: 10, halign: "center" }, 2: { cellWidth: 18, halign: "right" } },
  });

  let ty = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  const row = (label: string, value: string, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(bold ? 9.5 : 8);
    pdf.text(label, left, ty);
    pdf.text(value, right, ty, { align: "right" });
    ty += 4.5;
  };
  row("Subtotal", money(doc.subtotal));
  if (Number(doc.billDiscountAmount) > 0) row("Bill discount", `- ${money(doc.billDiscountAmount)}`);
  if (Number(doc.roundOff) !== 0) row("Round off", money(doc.roundOff));
  row("Grand Total", money(doc.grandTotal), true);
  if (Number(doc.saved) > 0) row("You saved", money(doc.saved));
  row("Paid by", paymentText(doc.paymentMode, doc.payments, "Rs."));
  pdf.setFontSize(7.5);
  pdf.setFont("helvetica", "normal");
  pdf.text(doc.shop.footer || "Thank you! Visit again", 40, ty + 3, { align: "center" });
  return pdf;
}

/** Builds the bill PDF in the given size. Returns the jsPDF document (call .output("blob") to get a Blob). */
export function renderBillPdf(doc: BillDocument, size: BillSize): jsPDF {
  return size === "a4" ? layoutA4(doc) : layoutThermal(doc);
}
