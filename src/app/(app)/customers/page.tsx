import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { listCustomers } from "@/lib/billing/history";
import { formatPaise } from "@/lib/billing/money";

export const metadata: Metadata = { title: "Customers" };

const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const customers = await listCustomers(q);

  return (
    <>
      <PageHeader title="Customers" description="Everyone who has been billed with a phone number." />
      <form className="mb-6 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Name or phone" aria-label="Search customers" className="h-12 flex-1 text-base" />
        <Button type="submit" variant="outline" className="h-12 px-5 text-base">Search</Button>
      </form>

      {customers.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          {q ? "No customer matches." : "No customers yet. They appear when a bill is saved with a phone number."}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {customers.map((c) => (
            <li key={c.id}>
              <Link href={`/customers/${c.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.name ?? "No name"}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {c.phone} · {c.billCount} bill{c.billCount === 1 ? "" : "s"}
                    {c.lastVisit && ` · last ${day.format(c.lastVisit)}`}
                  </p>
                </div>
                <p className="shrink-0 text-right font-semibold tabular-nums">{formatPaise(Math.round(Number(c.totalSpent) * 100))}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
