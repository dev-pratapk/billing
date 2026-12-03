import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { countCustomers, listCustomers } from "@/lib/billing/history";
import { pageInfo, parsePage } from "@/lib/paging";
import { formatPaise } from "@/lib/billing/money";
import { waLink } from "@/lib/bill-pdf/whatsapp";
import { getShopSettings } from "@/lib/shop/settings";

export const metadata: Metadata = { title: "Customers" };

const PAGE_SIZE = 50;

const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

const AWAY = [30, 60, 90];

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; away?: string; page?: string }> }) {
  const sp = await searchParams;
  const q = sp.q ?? "";
  const away = AWAY.includes(Number(sp.away)) ? Number(sp.away) : 0;
  const total = await countCustomers(q, away || undefined);
  const info = pageInfo(parsePage(sp.page), PAGE_SIZE, total);
  const [customers, shop] = await Promise.all([listCustomers(q, { limit: PAGE_SIZE, offset: info.offset }, away || undefined), getShopSettings()]);
  const shopName = shop.shopName ?? "VGR Boutique";
  const miss = (name: string | null) => `Hi ${name?.trim() || "there"}, we miss you at ${shopName}! New arrivals are in. Visit us soon 💐`;

  return (
    <>
      <PageHeader title="Customers" description="Everyone billed with a phone number, and customers you add." />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <form className="flex flex-1 gap-2" role="search">
          <Input name="q" defaultValue={q} placeholder="Name or phone" aria-label="Search customers" className="h-12 flex-1 text-base" />
          <Button type="submit" variant="outline" className="h-12 px-5 text-base">Search</Button>
        </form>
        <Link href="/customers/new" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-base text-primary-foreground">
          <Plus className="size-5" /> Add customer
        </Link>
      </div>

      <nav aria-label="Customer filter" className="mb-4 flex flex-wrap gap-2">
        {[{ v: 0, l: "Everyone" }, ...AWAY.map((d) => ({ v: d, l: `Not seen in ${d} days` }))].map((o) => (
          <Link
            key={o.v}
            href={o.v ? `/customers?away=${o.v}${q ? `&q=${encodeURIComponent(q)}` : ""}` : `/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`}
            aria-current={away === o.v ? "true" : undefined}
            className={`inline-flex h-11 items-center rounded-full border px-4 text-base font-medium ${away === o.v ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
          >
            {o.l}
          </Link>
        ))}
      </nav>
      {away > 0 && (
        <p className="mb-3 text-sm text-muted-foreground">Customers who bought before but not in the last {away} days. Tap the WhatsApp button to say hello.</p>
      )}

      {customers.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          {away ? `Nobody has been away for ${away} days. Good.` : q ? "No customer matches." : "No customers yet. They appear when a bill is saved with a phone number, or add one."}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {customers.map((c) => (
            <li key={c.id} className="flex items-center hover:bg-muted">
              <Link href={`/customers/${c.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.name ?? "No name"}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {c.phone} · {c.billCount} bill{c.billCount === 1 ? "" : "s"}
                    {c.lastVisit && ` · last ${day.format(c.lastVisit)}`}
                  </p>
                </div>
                <p className="shrink-0 text-right font-semibold tabular-nums">{formatPaise(Math.round(Number(c.totalSpent) * 100))}</p>
              </Link>
              {away > 0 && (
                <a
                  href={waLink(c.phone, miss(c.name)) ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`WhatsApp ${c.name ?? c.phone}`}
                  className="mr-3 inline-flex size-12 shrink-0 items-center justify-center rounded-lg border bg-background hover:bg-muted"
                >
                  <MessageCircle className="size-5" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager info={info} total={total} path="/customers" params={{ q, away: away ? String(away) : undefined }} noun="customers" />
    </>
  );
}
