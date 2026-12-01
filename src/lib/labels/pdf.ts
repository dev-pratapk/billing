/**
 * Labels as a PDF, drawn in the browser with the same sizes as printing (P8-05).
 * Standard PDF fonts have no ₹ sign, so prices show as "Rs." (same as bill PDFs).
 */
import { perPage, type LabelTemplate } from "./templates";

export type LabelItem = { productName: string; variantName: string; price: string; mrp: string | null; code: string };

const PT = 0.3528; // mm per point
const rs = (s: string) => s.replace(/₹\s?/g, "Rs. ");

function fit(doc: import("jspdf").jsPDF, text: string, maxW: number): string {
  if (doc.getTextWidth(text) <= maxW) return text;
  let t = text;
  while (t.length > 1 && doc.getTextWidth(`${t}…`) > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

export async function labelsPdf(items: LabelItem[], t: LabelTemplate, shopName: string): Promise<Blob> {
  const [{ jsPDF }, { default: JsBarcode }] = await Promise.all([import("jspdf"), import("jsbarcode")]);
  const orientation = t.pageW > t.pageH ? "l" : "p";
  const doc = new jsPDF({ unit: "mm", format: [t.pageW, t.pageH], orientation });
  const n = perPage(t);
  const barcodes = new Map<string, string>();
  const barcodeImage = (code: string) => {
    let url = barcodes.get(code);
    if (!url) {
      const canvas = document.createElement("canvas");
      JsBarcode(canvas, code, { format: "CODE128", width: 3, height: 90, displayValue: false, margin: 0 });
      url = canvas.toDataURL("image/png");
      barcodes.set(code, url);
    }
    return url;
  };

  items.forEach((it, i) => {
    if (i > 0 && i % n === 0) doc.addPage([t.pageW, t.pageH], orientation);
    const k = i % n;
    const x = t.left + (k % t.cols) * (t.w + t.gapX);
    const y = t.top + Math.floor(k / t.cols) * (t.h + t.gapY);
    const inner = t.w - 2 * t.padX;
    const f = t.font;
    let cy = y + t.padY + f.price * PT;

    doc.setFont("helvetica", "bold").setFontSize(f.price);
    const price = rs(it.price);
    doc.text(price, x + t.w - t.padX, cy, { align: "right" });
    doc.setFont("helvetica", "normal").setFontSize(f.shop);
    doc.text(fit(doc, shopName, inner - doc.getTextWidth(price) - 1), x + t.padX, cy);

    cy += f.name * PT + 0.6;
    doc.setFont("helvetica", "bold").setFontSize(f.name);
    doc.text(fit(doc, it.productName, inner), x + t.padX, cy);

    cy += f.variant * PT + 0.5;
    doc.setFont("helvetica", "normal").setFontSize(f.variant);
    doc.text(fit(doc, it.variantName || "Standard", inner * 0.6), x + t.padX, cy);
    if (it.mrp) {
      const mrp = `MRP ${rs(it.mrp)}`;
      doc.setFontSize(f.mrp);
      const w = doc.getTextWidth(mrp);
      const mx = x + t.w - t.padX;
      doc.text(mrp, mx, cy, { align: "right" });
      doc.setLineWidth(0.15).line(mx - w, cy - f.mrp * PT * 0.35, mx, cy - f.mrp * PT * 0.35);
    }

    const codeY = y + t.h - t.padY;
    const barY = codeY - f.code * PT - 0.4 - t.barH;
    doc.addImage(barcodeImage(it.code), "PNG", x + t.padX, barY, inner, t.barH);
    doc.setFontSize(f.code);
    doc.text(it.code, x + t.w / 2, codeY, { align: "center" });
  });
  return doc.output("blob");
}
