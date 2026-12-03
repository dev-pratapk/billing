import { paymentText } from "@/lib/billing/payments";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import QRCode from "qrcode";
import { registerReceiptFonts } from "./fonts";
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

/** "5899" → "₹5,899.00" (the receipt fonts have the ₹ sign). */
const rupee = (value: string | number) => money(value).replace("Rs. ", "₹");
const plain = (value: string | number) => money(value).replace("Rs. ", "");
const PT = 0.3528; // mm per point

/**
 * 80 mm receipt, design 12B (ADR 0020): logo left with the shop name in bold, address, bill and customer line, items table,
 * black TOTAL bar, payment, "You saved", QR to the bill link, "Thank you!". The page is as long as
 * the bill: drawn once to measure, then again on a page of that height.
 */
function layoutThermal(doc: BillDocument): jsPDF {
  const draw = (pdf: jsPDF): number => {
    const L = 4;
    const R = 76;
    const C = 40;
    let y = 3;
    const font = (family: "Manrope" | "ManropeX" | "Cinzel" | "GreatVibes", style: "normal" | "bold", size: number) => {
      pdf.setFont(family, style);
      pdf.setFontSize(size);
    };
    const rule = (dashed = false) => {
      pdf.setLineWidth(0.3);
      if (dashed) pdf.setLineDashPattern([0.9, 0.6], 0);
      pdf.line(L, y, R, y);
      if (dashed) pdf.setLineDashPattern([], 0);
    };
    pdf.setTextColor(0);
    pdf.setDrawColor(0);

    // Header (design 12B): logo on the left; shop name in bold, address and phones on the right
    const spaced = (p: string | null) => (p && /^\d{10}$/.test(p) ? `${p.slice(0, 5)} ${p.slice(5)}` : p);
    const phones = [doc.shop.phone1, doc.shop.phone2].filter(Boolean).map(spaced).join(" · ");
    const logoSrc = doc.logoThermal ?? doc.logo;
    let tx = L;
    let logoH = 0;
    if (logoSrc) {
      const logo = drawLogo(pdf, logoSrc, L, y, 19, 26);
      if (logo.w) {
        tx = L + logo.w + 3;
        logoH = logo.h;
      }
    }
    const textW = R - tx;
    font("ManropeX", "normal", 14);
    const nameLines = pdf.splitTextToSize(doc.shop.name, textW) as string[];
    font("Manrope", "normal", 6.6);
    const addrLines = doc.shop.address ? (pdf.splitTextToSize(doc.shop.address, textW) as string[]) : [];
    const textH = nameLines.length * 5.2 + addrLines.length * 2.8 + (phones ? 2.8 : 0);
    let ty = y + Math.max(0, (logoH - textH) / 2) + 4.4;
    const align = logoH ? "left" : "center";
    const ax = logoH ? tx : C;
    font("ManropeX", "normal", 14);
    pdf.text(nameLines, ax, ty, { align });
    ty += (nameLines.length - 1) * 5.2 + 3.6;
    font("Manrope", "normal", 6.6);
    if (addrLines.length) {
      pdf.text(addrLines, ax, ty, { align });
      ty += addrLines.length * 2.8;
    }
    if (phones) {
      pdf.text(`Ph ${phones}`, ax, ty, { align });
      ty += 2.8;
    }
    y = Math.max(y + logoH, ty - 1.4) + 1.6;
    y += 0.6;
    rule();
    y += 3.6;

    // Bill number, date, customer, staff
    font("Manrope", "normal", 7.1);
    pdf.text("Bill ", L, y);
    const billW = pdf.getTextWidth("Bill ");
    font("ManropeX", "normal", 7.1);
    pdf.text(doc.invoiceNo, L + billW, y);
    font("Manrope", "normal", 7.1);
    pdf.text(dateFmt.format(new Date(doc.invoiceDate)).replace(",", " ·").replace(/\b(am|pm)\b/, (m) => m.toUpperCase()), R, y, { align: "right" });
    y += 3.3;
    const who = doc.customer?.name || doc.customer?.phone ? [doc.customer?.name, spaced(doc.customer?.phone ?? null)].filter(Boolean).join(" · ") : "Walk-in";
    pdf.text(who, L, y);
    if (doc.staff) pdf.text(`By ${doc.staff}`, R, y, { align: "right" });
    y += 1.6;
    if (doc.status === "cancelled") {
      y += 3;
      font("ManropeX", "normal", 9);
      pdf.text("CANCELLED", C, y, { align: "center" });
      y += 1;
    }
    y += 0.8;
    rule();
    y += 3.4;

    // Items
    const Q = 45;
    const RATE = 59.5;
    font("Manrope", "bold", 6.2);
    pdf.setCharSpace(0.12);
    pdf.text("ITEM", L, y);
    pdf.text("QTY", Q, y, { align: "center" });
    pdf.text("RATE", RATE, y, { align: "right" });
    pdf.text("AMOUNT", R, y, { align: "right" });
    pdf.setCharSpace(0);
    y += 1.3;
    rule();
    y += 3.4;
    for (const it of doc.items) {
      const [main, ...rest] = it.name.split(" · ");
      font("Manrope", "bold", 7.2);
      const nameLines = pdf.splitTextToSize(main, 34) as string[];
      pdf.text(nameLines, L, y);
      font("Manrope", "normal", 7.2);
      pdf.text(String(it.qty), Q, y, { align: "center" });
      pdf.text(plain(it.rate), RATE, y, { align: "right" });
      font("Manrope", "bold", 7.2);
      pdf.text(plain(it.lineTotal), R, y, { align: "right" });
      y += (nameLines.length - 1) * 2.9;
      const showMrp = it.mrp !== null && Number(it.mrp) > Number(it.rate);
      if (rest.length || showMrp) {
        y += 2.8;
        font("Manrope", "normal", 6.5);
        let x = L;
        const variant = rest.join(" · ");
        const lead = variant ? (showMrp ? `${variant} · MRP ` : variant) : showMrp ? "MRP " : "";
        pdf.text(lead, x, y);
        x += pdf.getTextWidth(lead);
        if (showMrp) {
          const m = plain(it.mrp as string);
          pdf.text(m, x, y);
          pdf.setLineWidth(0.2);
          pdf.line(x, y - 6.5 * PT * 0.32, x + pdf.getTextWidth(m), y - 6.5 * PT * 0.32);
        }
      }
      y += 3.9;
    }
    y -= 1.2;
    rule(true);
    y += 3.4;

    // Totals
    const pieces = doc.items.reduce((n, it) => n + it.qty, 0);
    const line = (label: string, value: string) => {
      font("Manrope", "normal", 7.5);
      pdf.text(label, L, y);
      pdf.text(value, R, y, { align: "right" });
      y += 3.2;
    };
    line(`Sub total (${pieces} pc${pieces === 1 ? "" : "s"})`, plain(doc.subtotal));
    if (Number(doc.billDiscountAmount) > 0) line("Discount", `-${plain(doc.billDiscountAmount)}`);
    if (Number(doc.roundOff) !== 0) line("Round off", `${Number(doc.roundOff) > 0 ? "+" : ""}${plain(doc.roundOff)}`);

    // Black TOTAL bar
    y += 0.2;
    pdf.setFillColor(0, 0, 0);
    pdf.rect(L, y, R - L, 8.6, "F");
    pdf.setTextColor(255);
    font("Cinzel", "bold", 7.6);
    pdf.setCharSpace(0.8);
    pdf.text("TOTAL", L + 3, y + 5.6);
    pdf.setCharSpace(0);
    font("ManropeX", "normal", 12.8);
    pdf.text(rupee(doc.grandTotal), R - 3, y + 6.1, { align: "right" });
    pdf.setTextColor(0);
    y += 8.6 + 3.6;

    font("Manrope", "normal", 7.5);
    pdf.text("Paid", L, y);
    pdf.text(paymentText(doc.paymentMode, doc.payments, "₹"), R, y, { align: "right" });
    y += 1.6;

    if (Number(doc.saved) > 0) {
      y += 1.4;
      pdf.setLineWidth(0.35);
      pdf.rect(L, y, R - L, 5.6);
      font("ManropeX", "normal", 7.1);
      pdf.text(`You saved ${rupee(doc.saved)} today`, C, y + 3.8, { align: "center" });
      y += 5.6;
    }

    // QR to the bill + terms. The bill footer from Settings is the terms line (not a second "Thank you").
    const footer = doc.shop.footer?.trim();
    const terms = footer && !/^thank\s*you/i.test(footer) ? footer : null;
    y += 2.2;
    if (doc.billLink) {
      const size = 14;
      const qr = QRCode.create(doc.billLink, { errorCorrectionLevel: "M" });
      const n = qr.modules.size;
      const cell = size / n;
      pdf.setFillColor(0, 0, 0);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) pdf.rect(L + c * cell, y + r * cell, cell + 0.02, cell + 0.02, "F");
      const tx = L + size + 3;
      let ty = y + size / 2 - (terms ? 1.6 : 0) + 0.8;
      font("Manrope", "bold", 6.6);
      pdf.text("Scan for this bill on your phone.", tx, ty);
      if (terms) {
        font("Manrope", "normal", 6.6);
        const tl = pdf.splitTextToSize(terms, R - tx) as string[];
        ty += 2.8;
        pdf.text(tl, tx, ty);
      }
      y += size + 1.5;
    } else if (terms) {
      font("Manrope", "normal", 6.6);
      const tl = pdf.splitTextToSize(terms, R - L) as string[];
      pdf.text(tl, C, y + 2, { align: "center" });
      y += tl.length * 2.8 + 1;
    }

    // Thank you! · Visit again
    y += 5.4;
    font("GreatVibes", "normal", 18);
    const ty1 = "Thank you!";
    const w1 = pdf.getTextWidth(ty1);
    font("Manrope", "normal", 6.8);
    const ty2 = "  Visit again";
    const w2 = pdf.getTextWidth(ty2);
    const x0 = C - (w1 + w2) / 2;
    font("GreatVibes", "normal", 18);
    pdf.text(ty1, x0, y);
    font("Manrope", "normal", 6.8);
    pdf.text(ty2, x0 + w1, y);
    return y + 3;
  };

  const probe = new jsPDF({ unit: "mm", format: [80, 1000] });
  registerReceiptFonts(probe);
  const height = Math.ceil(draw(probe) + 2);
  const pdf = new jsPDF({ unit: "mm", format: [80, height] });
  registerReceiptFonts(pdf);
  draw(pdf);
  return pdf;
}

/** Builds the bill PDF in the given size. Returns the jsPDF document (call .output("blob") to get a Blob). */
export function renderBillPdf(doc: BillDocument, size: BillSize): jsPDF {
  return size === "a4" ? layoutA4(doc) : layoutThermal(doc);
}
