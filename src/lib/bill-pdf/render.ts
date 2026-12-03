import { paymentText } from "@/lib/billing/payments";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import QRCode from "qrcode";
import { registerBillFonts, registerReceiptFonts } from "./fonts";
import { amountInWords } from "./words";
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

/** "5899" → "₹5,899.00" (the bill fonts have the ₹ sign). */
const rupee = (value: string | number) => money(value).replace("Rs. ", "₹");
const plain = (value: string | number) => money(value).replace("Rs. ", "");
const PT = 0.3528; // mm per point

type RGB = [number, number, number];
const PINK: RGB = [179, 21, 95];
const PINK_DARK: RGB = [125, 11, 66];
const GOLD: RGB = [201, 150, 46];
const GOLD_LIGHT: RGB = [240, 207, 116];
const INK: RGB = [42, 26, 36];
const MUTED: RGB = [143, 122, 134];
const RULE: RGB = [239, 217, 196];

/** A left-to-right colour fade, drawn as thin strips (PDF has no gradient in jsPDF's basic API). */
function fadeRect(pdf: jsPDF, x: number, y: number, w: number, h: number, from: RGB, to: RGB) {
  const steps = 70;
  const sw = w / steps;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    pdf.setFillColor(...(from.map((c, k) => Math.round(c + (to[k] - c) * t)) as RGB));
    pdf.rect(x + i * sw, y, sw + 0.15, h, "F");
  }
}

/** The bill link as a QR drawn with squares (vector, sharp at any size). */
function drawQr(pdf: jsPDF, link: string, x: number, y: number, size: number, color: RGB = [0, 0, 0]) {
  const qr = QRCode.create(link, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const cell = size / n;
  pdf.setFillColor(...color);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) pdf.rect(x + c * cell, y + r * cell, cell + 0.02, cell + 0.02, "F");
}

/**
 * A4 bill, design P1 "Rose Royale" (ADR 0022): pink header with the shop logo and name in gold, bill
 * and payment cards, item table (item name in a serif, struck MRP), amount in words, grand total in
 * a pink box, a "Thank you" in script, a QR to the bill, terms and a signature line. Long bills
 * continue on more pages; the thank-you block sits at the bottom of the last page.
 */
function layoutA4(doc: BillDocument): jsPDF {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  registerBillFonts(pdf);
  pdf.setProperties({ title: `Bill ${doc.invoiceNo}`, subject: doc.shop.name, creator: doc.shop.name });
  const W = 210;
  const H = 297;
  const L = 12;
  const R = W - 12;
  const font = (family: "Manrope" | "ManropeX" | "Cinzel" | "Cormorant" | "GreatVibes", style: "normal" | "bold" | "italic", size: number) => {
    pdf.setFont(family, style);
    pdf.setFontSize(size);
  };

  // ---- Header band ----
  const HEAD = 52;
  fadeRect(pdf, 0, 0, W, HEAD, PINK, PINK_DARK);
  pdf.setFillColor(...GOLD);
  pdf.rect(0, HEAD, W, 1.3, "F");
  const logo = drawLogo(pdf, doc.logo, L, 6.5, 34, 40);
  const tx = logo.w ? L + logo.w + 7 : L;
  font("Cinzel", "bold", 21);
  pdf.setCharSpace(1.4);
  pdf.setTextColor(...GOLD_LIGHT);
  const nameLines = pdf.splitTextToSize(doc.shop.name.toUpperCase(), R - tx - 52) as string[];
  pdf.text(nameLines, tx, 20);
  pdf.setCharSpace(0);
  let ty = 20 + (nameLines.length - 1) * 8 + 7;
  if (doc.shop.tagline) {
    font("Cormorant", "italic", 12);
    pdf.setTextColor(255, 227, 239);
    pdf.text(doc.shop.tagline, tx, ty);
    ty += 6.5;
  }
  font("Manrope", "normal", 7.6);
  pdf.setTextColor(251, 225, 236);
  if (doc.shop.address) {
    const lines = pdf.splitTextToSize(doc.shop.address, R - tx - 52) as string[];
    pdf.text(lines, tx, ty);
    ty += lines.length * 3.7;
  }
  const spaced = (p: string | null) => (p && /^\d{10}$/.test(p) ? `${p.slice(0, 5)} ${p.slice(5)}` : p);
  const phones = [doc.shop.phone1, doc.shop.phone2].filter(Boolean).map(spaced).join(" · ");
  if (phones) pdf.text(phones, tx, ty);
  // Bill number and date, right
  font("Cinzel", "bold", 7.6);
  pdf.setCharSpace(2);
  pdf.setTextColor(...GOLD_LIGHT);
  pdf.text(doc.status === "cancelled" ? "CANCELLED" : "INVOICE", R, 19, { align: "right" });
  pdf.setCharSpace(0);
  font("Cormorant", "normal", 18);
  pdf.setTextColor(255, 255, 255);
  pdf.text(doc.invoiceNo, R, 27.5, { align: "right" });
  font("Manrope", "normal", 7.8);
  pdf.setTextColor(251, 225, 236);
  pdf.text(dateFmt.format(new Date(doc.invoiceDate)).replace(",", ","), R, 33.5, { align: "right" });

  // ---- Billed to / Payment cards ----
  let y = HEAD + 11;
  const card = (x: number, w: number, label: string, lines: { text: string; style: "bold" | "normal"; size: number; color?: RGB }[]) => {
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(...RULE);
    pdf.setLineWidth(0.25);
    pdf.rect(x, y, w, 21, "FD");
    pdf.setFillColor(...PINK);
    pdf.rect(x, y, 1.1, 21, "F");
    font("Manrope", "bold", 6.2);
    pdf.setCharSpace(0.5);
    pdf.setTextColor(...GOLD);
    pdf.text(label, x + 5, y + 5.6);
    pdf.setCharSpace(0);
    let cy = y + 11.4;
    for (const l of lines) {
      font(l.style === "bold" ? "Manrope" : "Manrope", l.style, l.size);
      pdf.setTextColor(...(l.color ?? INK));
      pdf.text(l.text, x + 5, cy, { maxWidth: w - 8 });
      cy += l.size * 0.5 + 1.2;
    }
  };
  const cardW = (R - L - 4) / 2;
  const who = doc.customer?.name || doc.customer?.phone;
  card(L, cardW, "BILLED TO", [
    { text: who ? (doc.customer?.name ?? doc.customer?.phone ?? "") : "Walk-in", style: "bold", size: 11 },
    ...(doc.customer?.name && doc.customer?.phone ? [{ text: spaced(doc.customer.phone) ?? "", style: "normal" as const, size: 8.6 }] : []),
  ]);
  card(L + cardW + 4, cardW, "PAYMENT", [
    { text: paymentText(doc.paymentMode, doc.payments, "₹"), style: "bold", size: 9 },
    ...(doc.staff ? [{ text: `Served by ${doc.staff}`, style: "normal" as const, size: 7.6, color: MUTED }] : []),
  ]);
  y += 21 + 9;

  // ---- Items ----
  const rows = doc.items.map((it) => {
    const [main, ...rest] = it.name.split(" · ");
    font("Cormorant", "normal", 12);
    const lines = pdf.splitTextToSize(main, 78) as string[];
    return { it, lines, variant: rest.join(" · ") };
  });
  autoTable(pdf, {
    startY: y,
    margin: { left: L, right: W - R },
    theme: "plain",
    head: [["NO", "DESCRIPTION", "QTY", "MRP", "PRICE", "AMOUNT"]],
    body: rows.map((r, i) => [String(i + 1), "", String(r.it.qty), r.it.mrp && Number(r.it.mrp) > Number(r.it.rate) ? plain(r.it.mrp) : "—", plain(r.it.rate), plain(r.it.lineTotal)]),
    styles: { font: "Manrope", fontStyle: "normal", fontSize: 8.4, cellPadding: { top: 3.4, bottom: 3.4, left: 2.4, right: 2.4 }, textColor: INK, valign: "top" },
    headStyles: { font: "Cinzel", fontStyle: "bold", fontSize: 6.8, fillColor: PINK, textColor: GOLD_LIGHT, cellPadding: { top: 3.2, bottom: 3.2, left: 2.4, right: 2.4 }, valign: "middle" },
    columnStyles: {
      0: { cellWidth: 11 },
      2: { cellWidth: 13, halign: "center" },
      3: { cellWidth: 25, halign: "right", textColor: MUTED },
      4: { cellWidth: 25, halign: "right" },
      5: { cellWidth: 28, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (d) => {
      if (d.section === "head" && [2, 3, 4, 5].includes(d.column.index)) d.cell.styles.halign = d.column.index === 2 ? "center" : "right";
      if (d.section === "body" && d.column.index === 1) {
        const r = rows[d.row.index];
        d.cell.styles.minCellHeight = 3.4 * 2 + r.lines.length * 5.2 + (r.variant ? 3.6 : 0);
      }
    },
    didDrawCell: (d) => {
      if (d.section !== "body") return;
      const { x, y: cy, width, height } = d.cell;
      if (d.column.index === 1) {
        const r = rows[d.row.index];
        font("Cormorant", "normal", 12);
        pdf.setTextColor(...INK);
        pdf.text(r.lines, x + 2.4, cy + 3.4 + 3.9);
        if (r.variant) {
          font("Manrope", "normal", 6.8);
          pdf.setTextColor(...MUTED);
          pdf.text(r.variant, x + 2.4, cy + 3.4 + 3.9 + (r.lines.length - 1) * 5.2 + 4);
        }
      }
      if (d.column.index === 3 && d.cell.text[0] && d.cell.text[0] !== "—") {
        const w = pdf.getTextWidth(d.cell.text[0]);
        pdf.setDrawColor(...MUTED);
        pdf.setLineWidth(0.2);
        pdf.line(x + width - 2.4 - w, cy + 3.4 + 1.5, x + width - 2.4, cy + 3.4 + 1.5);
      }
      if (d.column.index === 5) {
        pdf.setDrawColor(243, 227, 233);
        pdf.setLineWidth(0.25);
        pdf.line(L, cy + height, R, cy + height);
      }
    },
  });
  y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // ---- Totals ----
  const FOOT = 246; // the thank-you block starts here, on the last page
  if (y > FOOT - 46) {
    pdf.addPage();
    y = 20;
  }
  const colX = R - 74;
  font("Manrope", "bold", 6.2);
  pdf.setCharSpace(0.5);
  pdf.setTextColor(...GOLD);
  pdf.text("AMOUNT IN WORDS", L, y);
  pdf.setCharSpace(0);
  font("Cormorant", "italic", 12);
  pdf.setTextColor(...INK);
  const words = pdf.splitTextToSize(amountInWords(doc.grandTotal), colX - L - 8) as string[];
  pdf.text(words, L, y + 6);
  if (Number(doc.saved) > 0) {
    const label = `You saved ${rupee(doc.saved)}`;
    font("ManropeX", "normal", 8.8);
    const w = pdf.getTextWidth(label) + 11;
    const ry = y + 6 + words.length * 5.4 + 3;
    pdf.setFillColor(...GOLD_LIGHT);
    pdf.lines([[w - 3, 0], [3, 4.4], [-3, 4.4], [-(w - 3), 0]], L, ry, [1, 1], "F", true);
    pdf.setTextColor(90, 10, 48);
    pdf.text(label, L + 4, ry + 5.7);
  }
  let ry2 = y - 1;
  const line = (label: string, value: string) => {
    font("Manrope", "normal", 8.6);
    pdf.setTextColor(...INK);
    pdf.text(label, colX, ry2 + 4);
    pdf.text(value, R, ry2 + 4, { align: "right" });
    ry2 += 6.2;
  };
  const pieces = doc.items.reduce((n, it) => n + it.qty, 0);
  line(`Sub total · ${pieces} pc${pieces === 1 ? "" : "s"}`, rupee(doc.subtotal));
  if (Number(doc.billDiscountAmount) > 0) line("Discount", `− ${rupee(doc.billDiscountAmount)}`);
  if (Number(doc.roundOff) !== 0) line("Round off", `${Number(doc.roundOff) > 0 ? "+ " : "− "}${rupee(Math.abs(Number(doc.roundOff)))}`);
  ry2 += 1.6;
  fadeRect(pdf, colX, ry2, R - colX, 17, PINK, PINK_DARK);
  pdf.setFillColor(...GOLD);
  pdf.rect(colX, ry2 + 17, R - colX, 0.9, "F");
  font("Cinzel", "bold", 7);
  pdf.setCharSpace(1.1);
  pdf.setTextColor(...GOLD_LIGHT);
  pdf.text("GRAND TOTAL", colX + 5, ry2 + 10.2);
  pdf.setCharSpace(0);
  font("Cormorant", "normal", 20);
  pdf.text(rupee(doc.grandTotal), R - 5, ry2 + 11, { align: "right" });

  // ---- Thank you, QR, terms, signature (bottom of the last page) ----
  font("GreatVibes", "normal", 27);
  pdf.setTextColor(...PINK);
  pdf.text("Thank you for shopping with us", W / 2, FOOT + 12, { align: "center" });
  pdf.setDrawColor(...RULE);
  pdf.setLineWidth(0.3);
  pdf.line(L, FOOT + 19, R, FOOT + 19);
  if (doc.billLink) {
    drawQr(pdf, doc.billLink, L, FOOT + 23, 17, [109, 11, 60]);
    font("Manrope", "normal", 6.8);
    pdf.setTextColor(...MUTED);
    pdf.text(["Scan to get", "this bill again"], L + 20, FOOT + 29.5);
  }
  const terms = doc.shop.footer?.trim();
  if (terms) {
    font("Manrope", "normal", 6.8);
    pdf.setTextColor(...MUTED);
    pdf.text(pdf.splitTextToSize(terms, 70) as string[], W / 2, FOOT + 28, { align: "center" });
  }
  font("Manrope", "normal", 7);
  pdf.setTextColor(...MUTED);
  pdf.text(`For ${doc.shop.name}`, R, FOOT + 25, { align: "right" });
  pdf.setDrawColor(...MUTED);
  pdf.setLineWidth(0.25);
  pdf.line(R - 52, FOOT + 38, R, FOOT + 38);
  pdf.text("Authorised Signatory", R - 26, FOOT + 42, { align: "center" });
  return pdf;
}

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
      drawQr(pdf, doc.billLink, L, y, size);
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
