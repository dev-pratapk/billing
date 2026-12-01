"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { queueBillAgain } from "../../_actions/billing";

export type SendingJob = {
  id: string;
  kind: "print" | "whatsapp";
  printSize: "a4" | "thermal80" | null;
  status: string;
  lastError: string | null;
  at: string;
};

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function label(j: SendingJob) {
  const what = j.kind === "print" ? `Print ${j.printSize === "a4" ? "A4" : "80 mm"}` : "WhatsApp";
  const state =
    j.status === "done" ? (j.kind === "print" ? "printed" : "sent")
    : j.status === "failed" ? `failed: ${j.lastError ?? "unknown"}`
    : j.lastError ? `will try again (${j.lastError})`
    : j.kind === "print" ? "waiting for the counter printer" : "waiting to send";
  return `${what} · ${state}`;
}

/** What was printed / sent for this bill, and buttons to do it again. */
export function BillSending({ invoiceId, jobs, canWhatsApp }: { invoiceId: string; jobs: SendingJob[]; canWhatsApp: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const again = (kind: "print" | "whatsapp", size?: "a4" | "thermal80") =>
    start(async () => {
      const r = await queueBillAgain({ invoiceId, kind, size });
      if (!r.ok) return void toast.error(r.error);
      toast.success(kind === "print" ? "Sent to the counter printer" : "WhatsApp is on the way");
      router.refresh();
    });
  return (
    <section aria-label="Automatic sending" className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-base font-semibold">Automatic print and WhatsApp</h2>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing printed or sent automatically for this bill.</p>
      ) : (
        <ul className="space-y-1 text-sm" aria-label="Sending history">
          {jobs.map((j) => (
            <li key={j.id} className={j.status === "failed" ? "text-destructive" : j.status === "done" ? "" : "text-muted-foreground"}>
              {label(j)} <span className="text-muted-foreground">· {when.format(new Date(j.at))}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-12 text-base" disabled={pending} onClick={() => again("print", "thermal80")}>
          <Printer className="size-5" /> Counter printer 80 mm
        </Button>
        <Button type="button" variant="outline" className="h-12 text-base" disabled={pending} onClick={() => again("print", "a4")}>
          <Printer className="size-5" /> Counter printer A4
        </Button>
        {canWhatsApp && (
          <Button type="button" variant="outline" className="col-span-2 h-12 text-base" disabled={pending} onClick={() => again("whatsapp")}>
            <MessageCircle className="size-5" /> WhatsApp again (automatic)
          </Button>
        )}
      </div>
    </section>
  );
}
