"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { markBillChecked } from "../../_actions/billing";

/** Offline bill with a difference: the note, and "Mark checked" for the owner (ADR 0007). */
export function ReviewNote({ invoiceId, note, needsReview, offline, canMark }: { invoiceId: string; note: string | null; needsReview: boolean; offline: boolean; canMark: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!offline && !needsReview) return null;
  return (
    <section
      aria-label="Offline bill"
      className={needsReview ? "mb-6 space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4" : "mb-6 rounded-xl border bg-card p-4 text-sm text-muted-foreground"}
    >
      {needsReview ? (
        <>
          <p className="font-medium">Made offline. Please check this bill.</p>
          {note && <p className="text-base">{note}</p>}
          <p className="text-sm text-muted-foreground">The customer paid what the bill shows. Fix stock or prices if needed, then mark it checked.</p>
          {canMark && (
            <Button
              className="h-12 text-base"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await markBillChecked(invoiceId);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Marked as checked");
                  router.refresh();
                })
              }
            >
              Mark checked
            </Button>
          )}
        </>
      ) : (
        <p>Made offline on the counter laptop and synced.{note ? ` Note: ${note}` : ""}</p>
      )}
    </section>
  );
}
