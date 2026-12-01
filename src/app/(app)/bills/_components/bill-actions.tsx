"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { billFileName } from "@/lib/bill-pdf/names";
import { downloadBlob, printBlob, uploadBillPdf } from "@/lib/bill-pdf/client";
import { renderBillPdf } from "@/lib/bill-pdf/render";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { fillTemplate, waLink, waNumber } from "@/lib/bill-pdf/whatsapp";
import { cancelBill, markWhatsAppSent, prepareBill } from "../../_actions/billing";

/** Shows an error; returns nothing so it can be used in transitions. */
function fail(message: string): void {
  toast.error(message);
}

type Props = {
  invoiceId: string;
  invoiceNo: string;
  status: "paid" | "cancelled";
  customerPhone: string | null;
  hasPdf: boolean;
  shareToken: string | null;
  /** A bill with returns cannot be cancelled (ADR 0008). */
  hasReturns?: boolean;
};

export function BillActions(p: Props) {
  const router = useRouter();
  const [busy, startBusy] = useTransition();
  const [pdfStored, setPdfStored] = useState(p.hasPdf);
  const paid = p.status === "paid";
  const phoneOk = Boolean(waNumber(p.customerPhone));

  async function withDoc(run: (doc: BillDocument) => Promise<void>) {
    const res = await prepareBill(p.invoiceId);
    if (!res.ok) return fail(res.error);
    await run(res.doc);
  }

  function download() {
    startBusy(() =>
      withDoc(async (doc) => {
        downloadBlob(renderBillPdf(doc, "a4").output("blob"), billFileName(doc.invoiceNo, doc.customer?.name));
      }),
    );
  }

  function print(size: "a4" | "thermal80") {
    startBusy(() =>
      withDoc(async (doc) => {
        printBlob(renderBillPdf(doc, size).output("blob"));
      }),
    );
  }

  function whatsapp() {
    startBusy(() =>
      withDoc(async (doc) => {
        const a4 = renderBillPdf(doc, "a4").output("blob");
        if (!pdfStored) {
          const up = await uploadBillPdf(p.invoiceId, a4);
          if (!up.ok) return fail(up.error);
          setPdfStored(true);
        }
        const token = doc.shareToken ?? p.shareToken;
        if (!token) return fail("This bill has no link yet.");
        const message = fillTemplate(doc.whatsappTemplate, {
          name: doc.customer?.name ?? null,
          invoiceNo: doc.invoiceNo,
          grandTotal: doc.grandTotal,
          billLink: `${window.location.origin}/b/${token}`,
        });
        const file = new File([a4], billFileName(doc.invoiceNo, doc.customer?.name), { type: "application/pdf" });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        try {
          if (nav.share && nav.canShare?.({ files: [file] })) {
            await nav.share({ files: [file], text: message, title: doc.invoiceNo });
          } else {
            const link = waLink(p.customerPhone, message);
            if (!link) return fail("This customer has no valid phone number.");
            window.open(link, "_blank", "noopener");
          }
          await markWhatsAppSent(p.invoiceId);
        } catch (err) {
          if (!(err instanceof DOMException && err.name === "AbortError")) toast.error("Could not open WhatsApp.");
        }
      }),
    );
  }

  function cancel() {
    if (!window.confirm(`Cancel bill ${p.invoiceNo}? Its items go back into stock. The bill stays in the list as cancelled.`)) return;
    startBusy(async () => {
      const res = await cancelBill(p.invoiceId);
      if (!res.ok) return fail(res.error);
      toast.success(`${p.invoiceNo} cancelled. Stock is back.`);
      router.refresh();
    });
  }

  return (
    <section aria-label="Bill actions" className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">Bill actions</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button variant="outline" className="h-12 text-base" disabled={busy} onClick={download}>Download PDF</Button>
        <Button variant="outline" className="h-12 text-base" disabled={busy} onClick={() => print("a4")}>Print A4</Button>
        <Button variant="outline" className="h-12 text-base" disabled={busy} onClick={() => print("thermal80")}>Print 80 mm</Button>
        <Button className="h-12 text-base" disabled={busy || !paid || !phoneOk} onClick={whatsapp}>Send on WhatsApp</Button>
      </div>
      {paid && !phoneOk && <p className="text-sm text-muted-foreground">No phone number on this bill. Use Download PDF instead.</p>}
      {p.shareToken && pdfStored && paid && (
        <p className="break-all text-sm text-muted-foreground">
          Bill link: <a href={`/b/${p.shareToken}`} target="_blank" rel="noreferrer" className="underline">/b/{p.shareToken}</a>
        </p>
      )}
      {paid && !p.hasReturns && (
        <div className="border-t pt-4">
          <Button variant="destructive" className="h-12 w-full text-base sm:w-auto" disabled={busy} onClick={cancel}>
            Cancel this bill
          </Button>
          <p className="mt-2 text-sm text-muted-foreground">
            The bill is kept and marked cancelled, and stock is put back. <Link href="/bills" className="underline">Back to bills</Link>
          </p>
        </div>
      )}
      {paid && p.hasReturns && (
        <p className="border-t pt-4 text-sm text-muted-foreground">
          This bill has returns, so it can&apos;t be cancelled. Record a return for the other items instead.
        </p>
      )}
    </section>
  );
}
