"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { renderBillPdf } from "@/lib/bill-pdf/render";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { billFileName } from "@/lib/bill-pdf/names";
import { fillTemplate, waLink, waNumber } from "@/lib/bill-pdf/whatsapp";
import { formatPaise } from "@/lib/billing/money";
import { markWhatsAppSent, prepareBill } from "../_actions/billing";

export type SavedBill = {
  invoiceId: string;
  invoiceNo: string;
  grandTotal: string;
  shareToken: string;
  negativeStock: { sku: string; productName: string; stockQty: number }[];
};

/** Prints a PDF blob through a hidden frame. Works on desktop browsers; phones use Share instead. */
function printBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  frame.src = url;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(frame);
}

export function BillDone({ saved, onNewBill }: { saved: SavedBill; onNewBill: () => void }) {
  const [doc, setDoc] = useState<BillDocument | null>(null);
  const [a4, setA4] = useState<Blob | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);

  // Build the A4 PDF, then store it so the public link works. Retries on the button.
  useEffect(() => {
    let live = true;
    (async () => {
      setError(null);
      const res = await prepareBill(saved.invoiceId);
      if (!live) return;
      if (!res.ok) return setError(res.error);
      const blob = renderBillPdf(res.doc, "a4").output("blob");
      const up = await fetch(`/api/bills/${saved.invoiceId}/pdf`, {
        method: "POST",
        headers: { "content-type": "application/pdf" },
        body: blob,
      }).catch(() => null);
      if (!live) return;
      if (!up || !up.ok) {
        const body = up ? await up.json().catch(() => null) : null;
        return setError((body as { error?: string } | null)?.error ?? "Could not save the bill PDF. Check the connection and try again.");
      }
      setDoc(res.doc);
      setA4(blob);
      setUploaded(true);
    })();
    return () => {
      live = false;
    };
  }, [saved.invoiceId, attempt]);

  const billLink = typeof window !== "undefined" ? `${window.location.origin}/b/${saved.shareToken}` : `/b/${saved.shareToken}`;
  const phone = doc?.customer?.phone ?? null;
  const canWhatsApp = Boolean(doc && uploaded && waNumber(phone));
  const message = doc
    ? fillTemplate(doc.whatsappTemplate, {
        name: doc.customer?.name ?? null,
        invoiceNo: doc.invoiceNo,
        grandTotal: doc.grandTotal,
        billLink,
      })
    : "";

  async function sendWhatsApp() {
    if (!doc || !a4) return;
    setSending(true);
    const file = new File([a4], billFileName(doc.invoiceNo, doc.customer?.name), { type: "application/pdf" });
    try {
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        // Phones: the share sheet lets the owner pick WhatsApp, with the PDF attached.
        await nav.share({ files: [file], text: message, title: doc.invoiceNo });
      } else {
        // Laptops: open the chat with the customer's number and the bill link in the text.
        const link = waLink(phone, message);
        if (!link) return toast.error("This customer has no valid phone number.");
        window.open(link, "_blank", "noopener");
      }
      await markWhatsAppSent(saved.invoiceId);
      toast.success("Sent. Check WhatsApp.");
    } catch (err) {
      // The owner closed the share sheet: not an error
      if (!(err instanceof DOMException && err.name === "AbortError")) toast.error("Could not open WhatsApp. Use Download PDF instead.");
    } finally {
      setSending(false);
    }
  }

  function download() {
    if (!a4 || !doc) return;
    const url = URL.createObjectURL(a4);
    const a = document.createElement("a");
    a.href = url;
    a.download = billFileName(doc.invoiceNo, doc.customer?.name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  function printSize(size: "a4" | "thermal80") {
    if (!doc) return;
    printBlob(size === "a4" && a4 ? a4 : renderBillPdf(doc, "thermal80").output("blob"));
  }

  return (
    <div className="mx-auto max-w-lg space-y-6 py-6 text-center">
      <p className="text-sm font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Bill saved</p>
      <p className="text-4xl font-semibold tabular-nums">{saved.invoiceNo}</p>
      <p className="text-2xl tabular-nums">{formatPaise(Number(saved.grandTotal) * 100)}</p>

      {saved.negativeStock.length > 0 && (
        <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-left">
          <p className="font-medium">Some items are now below zero in stock. Fix the stock count.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {saved.negativeStock.map((n) => (
              <li key={n.sku}>
                {n.productName} <span className="font-mono">{n.sku}</span>: {n.stockQty} pcs
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-left">
          <p className="font-medium text-destructive">{error}</p>
          <Button variant="outline" className="h-12 text-base" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      )}

      {!error && !uploaded && <p className="text-muted-foreground">Preparing the bill…</p>}

      <div className="grid gap-3">
        <Button className="h-14 text-base" disabled={!canWhatsApp || sending} onClick={sendWhatsApp}>
          {sending ? "Opening…" : "Send on WhatsApp"}
        </Button>
        {doc && uploaded && !phone && (
          <p className="text-sm text-muted-foreground">No phone number on this bill. Use Download PDF and send it yourself.</p>
        )}
        <Button variant="outline" className="h-14 text-base" disabled={!a4} onClick={download}>Download PDF</Button>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="h-14 text-base" disabled={!doc} onClick={() => printSize("a4")}>Print A4</Button>
          <Button variant="outline" className="h-14 text-base" disabled={!doc} onClick={() => printSize("thermal80")}>Print 80 mm</Button>
        </div>
        <Button className="h-14 text-base" variant="secondary" onClick={onNewBill}>New Bill</Button>
      </div>

      {uploaded && (
        <p className="break-all text-xs text-muted-foreground">
          Bill link: <a href={`/b/${saved.shareToken}`} className="underline" target="_blank" rel="noreferrer">{billLink}</a>
        </p>
      )}
    </div>
  );
}
