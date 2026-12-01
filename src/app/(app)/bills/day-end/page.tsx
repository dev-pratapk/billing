import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { istToday } from "@/lib/billing/dates";
import { formatPaise } from "@/lib/billing/money";
import { paymentSplit, periodSummary } from "@/lib/dashboard/queries";
import { requireOwner } from "@/lib/session";
import { DayEndGuard } from "./day-end-guard";

export const metadata: Metadata = { title: "Day end" };

const rupees = (v: string | number) => formatPaise(Math.round(Number(v) * 100));
const label = (m: string) => ({ cash: "Cash", upi: "UPI", card: "Card", mixed: "Mixed" })[m] ?? m;

/** Today's money by payment mode, after refunds (IST day). Owner only, like the Dashboard. */
export default async function DayEndPage() {
  await requireOwner();
  const today = istToday();
  const [sum, split] = await Promise.all([periodSummary({ from: today, to: today }), paymentSplit({ from: today, to: today })]);
  return (
    <>
      <Link href="/bills" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Bills
      </Link>
      <PageHeader title={`Day end · ${today}`} description="Count the drawer against these numbers. Refunds given today are taken off." />
      <DayEndGuard>
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Bills</p><p className="text-2xl font-semibold tabular-nums">{sum.bills}</p></div>
            <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Refunds</p><p className="text-2xl font-semibold tabular-nums">{rupees(sum.refunds)}</p></div>
            <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Money kept</p><p className="text-2xl font-semibold tabular-nums">{rupees(sum.sales)}</p></div>
          </div>
          <section aria-label="By payment mode">
            <h2 className="mb-2 text-lg font-semibold">By payment mode</h2>
            {split.length === 0 ? (
              <p className="text-muted-foreground">No bills today.</p>
            ) : (
              <ul className="divide-y rounded-xl border bg-card">
                {split.map((p) => (
                  <li key={p.mode} className="flex items-center justify-between p-4 text-base">
                    <span>{label(p.mode)} <span className="text-sm text-muted-foreground">· {p.bills} bill{p.bills === 1 ? "" : "s"}</span></span>
                    <span className="font-semibold tabular-nums">{rupees(p.sales)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </DayEndGuard>
    </>
  );
}
