"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { formatPaise } from "@/lib/billing/money";
import type { OfflineBill } from "@/lib/offline/types";

type Props =
  | { bill: OfflineBill; onNewBill: () => void }
  | { preloadOnly: true; onReady: () => void }
  /** Prints the bill right after an offline save, through this same cached code (ADR 0018). */
  | { printBill: OfflineBill; size: "a4" | "thermal80"; onPrinted: (ok: boolean) => void };

/**
 * The offline success screen, loaded in the browser only (its PDF code stays out of the server
 * Worker). ONE import site for the whole app: the status bar renders it with `preloadOnly` while
 * online, so New Bill can show it later with no internet (ADR 0007).
 */
export const OfflineBillDoneLazy = dynamic<Props>(
  () =>
    import("./offline-bill-done")
      .then((m) => m.OfflineBillDone as React.ComponentType<Props>)
      // Its code could not load (no internet and not kept yet): the bill IS saved; say so plainly
      .catch(() => SavedOnLaptopPlain),
  { ssr: false },
);

function SavedOnLaptopPlain(props: Props) {
  if ("printBill" in props) return <PrintFailed onPrinted={props.onPrinted} />;
  if ("preloadOnly" in props) return null;
  const { bill, onNewBill } = props;
  return (
    <div className="mx-auto max-w-lg space-y-6 py-6 text-center">
      <p className="text-sm font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Bill saved on this laptop</p>
      <p className="text-4xl font-semibold tabular-nums">{bill.invoiceNo}</p>
      <p className="text-2xl tabular-nums">{formatPaise(bill.grandTotal)}</p>
      <p className="rounded-xl border p-4 text-base">The PDF can be printed from Bills once the internet is back.</p>
      <Button className="h-14 w-full text-lg" onClick={onNewBill}>New Bill</Button>
    </div>
  );
}

function PrintFailed({ onPrinted }: { onPrinted: (ok: boolean) => void }) {
  useEffect(() => onPrinted(false), [onPrinted]);
  return null;
}
