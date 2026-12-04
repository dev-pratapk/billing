"use client";

import { useEffect, useRef } from "react";
import { printBlob, uploadBillPdf } from "@/lib/bill-pdf/client";
import { renderBillPdf } from "@/lib/bill-pdf/render";
import { forReceipt, withBillLink } from "@/lib/bill-pdf/thermal-logo";
import { prepareBill } from "../_actions/billing";

/** Bills already handled on this page (React may run an effect twice; a bill must print once). */
const handled = new Set<string>();

/**
 * Runs in the background right after Save (ADR 0019), while the next bill is being made:
 * prints the bill on this laptop's printer when asked (no print window in the desktop app with printers
 * chosen, ADR 0024, or in Chrome started with --kiosk-printing), and stores the A4 PDF so the bill link sent on WhatsApp opens it. Draws nothing.
 */
export function AfterSave({
  invoiceId,
  print,
  onDone,
}: {
  invoiceId: string;
  print: "a4" | "thermal80" | null;
  onDone: (r: { printed: boolean | null }) => void;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (handled.has(invoiceId)) return;
    handled.add(invoiceId);
    void (async () => {
      let printed: boolean | null = print ? false : null;
      try {
        const res = await prepareBill(invoiceId);
        if (!res.ok) throw new Error(res.error);
        const a4 = renderBillPdf(withBillLink(res.doc), "a4").output("blob");
        if (print) {
          await printBlob(print === "a4" ? a4 : renderBillPdf(await forReceipt(res.doc), "thermal80").output("blob"), print);
          printed = true;
        }
        await uploadBillPdf(invoiceId, a4).catch(() => null); // the link still works later from the bill page
      } catch {
        /* printed stays false: the strip says "could not print" and the bill page can print it */
      }
      done.current({ printed });
    })();
  }, [invoiceId, print]);
  return null;
}
