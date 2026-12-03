import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Missing bill numbers" };

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Reserved bill numbers that were never used (ADR 0007), so every number is accounted for. */
export default async function VoidNumbersPage() {
  await requireUser();
  const rows = await getDb()
    .select({ invoiceNo: schema.voidBillNumbers.invoiceNo, reason: schema.voidBillNumbers.reason, voidedAt: schema.voidBillNumbers.voidedAt, device: schema.offlineDevices.name })
    .from(schema.voidBillNumbers)
    .leftJoin(schema.offlineDevices, eq(schema.offlineDevices.id, schema.voidBillNumbers.deviceId))
    .orderBy(desc(schema.voidBillNumbers.voidedAt), desc(schema.voidBillNumbers.invoiceNo))
    .limit(500);
  return (
    <>
      <Link href="/bills" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Bills
      </Link>
      <PageHeader
        title="Missing bill numbers"
        description="Numbers saved for an offline laptop that were never used. They have no bill, so the bill numbers have no hidden gaps."
      />
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No void numbers.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.invoiceNo} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <span className="font-medium tabular-nums">{r.invoiceNo}</span>
              <span className="text-sm text-muted-foreground">
                {r.reason}{r.device ? ` (${r.device})` : ""} · {when.format(r.voidedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
