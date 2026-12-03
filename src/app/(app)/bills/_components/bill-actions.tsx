"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { billFileName } from "@/lib/bill-pdf/names";
import { downloadBlob, printBlob } from "@/lib/bill-pdf/client";
import { renderBillPdf } from "@/lib/bill-pdf/render";
import { forReceipt, withBillLink } from "@/lib/bill-pdf/thermal-logo";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { sendBillOnWhatsApp } from "@/lib/bill-pdf/send-whatsapp";
import { waNumber } from "@/lib/bill-pdf/whatsapp";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cancelBill, prepareBill } from "../../_actions/billing";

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
  /** Only the owner cancels bills (ADR 0013). */
  canCancel?: boolean;
};

export function BillActions(p: Props) {
  const router = useRouter();
  const [busy, startBusy] = useTransition();
  const [pdfStored, setPdfStored] = useState(p.hasPdf);
  const [confirmOpen, setConfirmOpen] = useState(false);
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
        downloadBlob(renderBillPdf(withBillLink(doc), "a4").output("blob"), billFileName(doc.invoiceNo, doc.customer?.name));
      }),
    );
  }

  function print(size: "a4" | "thermal80") {
    startBusy(() =>
      withDoc(async (doc) => {
        printBlob(renderBillPdf(size === "thermal80" ? await forReceipt(doc) : withBillLink(doc), size).output("blob"));
      }),
    );
  }

  function whatsapp() {
    startBusy(async () => {
      const r = await sendBillOnWhatsApp({ invoiceId: p.invoiceId, customerPhone: p.customerPhone, pdfStored });
      if (r.ok === true) setPdfStored(true);
      else if (r.ok === false) fail(r.error);
    });
  }

  function cancel() {
    startBusy(async () => {
      const res = await cancelBill(p.invoiceId);
      if (!res.ok) return fail(res.error);
      setConfirmOpen(false);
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
      {paid && !p.hasReturns && p.canCancel !== false && (
        <div className="border-t pt-4">
          <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <DialogTrigger render={<Button variant="destructive" className="h-12 w-full text-base sm:w-auto" disabled={busy} />}>
              Cancel this bill
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="text-lg">Cancel bill {p.invoiceNo}?</DialogTitle>
                <DialogDescription className="text-base">
                  Its items go back into stock. The bill stays in the list, marked cancelled. This can&apos;t be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" className="h-12 text-base" />}>Keep the bill</DialogClose>
                <Button variant="destructive" className="h-12 text-base" disabled={busy} onClick={cancel}>
                  {busy ? "Cancelling…" : "Yes, cancel bill"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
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
