"use client";

import { useEffect, useRef, useState } from "react";
import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob, printBlob } from "@/lib/bill-pdf/client";
import { billFileName } from "@/lib/bill-pdf/names";
import { renderBillPdf } from "@/lib/bill-pdf/render";
import { forReceipt, withBillLink } from "@/lib/bill-pdf/thermal-logo";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { formatPaise, paiseToDbString } from "@/lib/billing/money";
import { getSnapshot } from "@/lib/offline/store";
import type { OfflineBill, Snapshot } from "@/lib/offline/types";

/** The bill as a document for the PDF, built on the laptop with no server. */
export function offlineBillDocument(bill: OfflineBill, shop: Snapshot["shop"]): BillDocument {
  const s = paiseToDbString;
  const mrpSaving = bill.items.reduce((sum, l) => sum + (l.mrp !== null && l.mrp > l.rate ? (l.mrp - l.rate) * l.qty : 0), 0);
  const discounts = bill.items.reduce((sum, l) => sum + l.discountAmount, 0) + bill.billDiscountAmount;
  return {
    invoiceId: bill.clientId,
    invoiceNo: bill.invoiceNo,
    invoiceDate: bill.createdAt,
    status: "paid",
    shop: { name: shop.name, address: shop.address, phone1: shop.phone1, phone2: shop.phone2, footer: shop.footer, tagline: shop.tagline },
    customer: bill.customer ? { name: bill.customer.name, phone: bill.customer.phone } : null,
    items: bill.items.map((l) => ({
      name: l.itemName,
      mrp: l.mrp === null ? null : s(l.mrp),
      qty: l.qty,
      rate: s(l.rate),
      discountAmount: s(l.discountAmount),
      lineTotal: s(l.lineTotal),
    })),
    subtotal: s(bill.subtotal),
    billDiscountAmount: s(bill.billDiscountAmount),
    roundOff: s(bill.roundOff),
    grandTotal: s(bill.grandTotal),
    saved: s(mrpSaving + discounts),
    paymentMode: bill.paymentMode,
    payments: bill.payments,
    shareToken: null,
    pdfKey: null,
    whatsappTemplate: shop.whatsappTemplate,
    logo: shop.logo,
  };
}

/** Success screen for a bill saved on the laptop (no internet). PDF and print work; WhatsApp after sync. */
export function OfflineBillDone(
  props:
    | { bill: OfflineBill; onNewBill: () => void }
    | { preloadOnly: true; onReady: () => void }
    | { printBill: OfflineBill; size: "a4" | "thermal80"; onPrinted: (ok: boolean) => void },
) {
  if ("printBill" in props) return <PrintNow bill={props.printBill} size={props.size} onPrinted={props.onPrinted} />;
  return <DoneScreen {...props} />;
}

const printedBills = new Set<string>();

/** Prints a bill saved on the laptop right after Save, with no internet (ADR 0018). Draws nothing. */
function PrintNow({ bill, size, onPrinted }: { bill: OfflineBill; size: "a4" | "thermal80"; onPrinted: (ok: boolean) => void }) {
  // Print once per bill, whatever the parent re-renders
  const done = useRef(onPrinted);
  useEffect(() => {
    done.current = onPrinted;
  });
  useEffect(() => {
    let live = true;
    void getSnapshot()
      .then(async (snap) => {
        if (!snap) return false;
        if (!live || printedBills.has(bill.clientId)) return true; // never twice for one bill
        printedBills.add(bill.clientId);
        const doc = { ...offlineBillDocument(bill, snap.shop), staff: snap.user.name.trim().split(/\s+/)[0] };
        await printBlob(renderBillPdf(size === "thermal80" ? await forReceipt(doc) : withBillLink(doc), size).output("blob"), size);
        return true;
      })
      .catch(() => false)
      .then((ok) => {
        if (live) done.current(ok);
      });
    return () => {
      live = false;
    };
  }, [bill, size]);
  return null;
}

function DoneScreen(props: { bill: OfflineBill; onNewBill: () => void } | { preloadOnly: true; onReady: () => void }) {
  const [doc, setDoc] = useState<BillDocument | null>(null);
  const bill = "bill" in props ? props.bill : null;
  const onReady = "preloadOnly" in props ? props.onReady : null;

  useEffect(() => {
    if (onReady) return onReady(); // loaded while online; nothing to show
    if (!bill) return;
    void getSnapshot().then((snap) => {
      if (snap) setDoc(offlineBillDocument(bill, snap.shop));
    });
  }, [bill, onReady]);

  if (!bill || !("onNewBill" in props)) return null;
  const { onNewBill } = props;

  return (
    <div className="mx-auto max-w-lg space-y-6 py-6 text-center">
      <p className="text-sm font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Bill saved on this laptop</p>
      <p className="text-4xl font-semibold tabular-nums">{bill.invoiceNo}</p>
      <p className="text-2xl tabular-nums">{formatPaise(bill.grandTotal)}</p>
      <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-left text-base">
        <CloudOff className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        No internet. The bill is kept on this laptop and goes to the server by itself when the internet is
        back. Send it on WhatsApp after that, from Bills.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Button variant="outline" className="h-12 text-base" disabled={!doc} onClick={() => doc && downloadBlob(renderBillPdf(withBillLink(doc), "a4").output("blob"), billFileName(doc.invoiceNo, doc.customer?.name))}>
          Download PDF
        </Button>
        <Button variant="outline" className="h-12 text-base" disabled={!doc} onClick={() => doc && void printBlob(renderBillPdf(withBillLink(doc), "a4").output("blob"), "a4")}>
          Print A4
        </Button>
        <Button variant="outline" className="h-12 text-base" disabled={!doc} onClick={() => doc && void forReceipt(doc).then((d) => printBlob(renderBillPdf(d, "thermal80").output("blob"), "thermal80"))}>
          Print 80 mm
        </Button>
      </div>
      <Button className="h-14 w-full text-lg" onClick={onNewBill}>New Bill</Button>
    </div>
  );
}
