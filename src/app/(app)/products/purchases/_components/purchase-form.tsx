"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/date-field";
import { Label } from "@/components/ui/label";
import { createPurchase, searchPurchaseVariants, type PurchaseVariant } from "../actions";

type Line = { v: PurchaseVariant; qty: string; cost: string };

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const paise = (v: string) => {
  const t = v.replace(/[₹,\s]/g, "");
  return /^\d{1,7}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null;
};

/** Supplier bill → many lines → one save. Scanning an item already on the list adds 1 to it. */
export function PurchaseForm() {
  const router = useRouter();
  const [supplier, setSupplier] = useState("");
  const [billNo, setBillNo] = useState("");
  const [billDate, setBillDate] = useState(today);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PurchaseVariant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();
  const scanRef = useRef<HTMLInputElement>(null);

  function add(v: PurchaseVariant) {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.v.variantId === v.variantId);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: String((Number.parseInt(l.qty, 10) || 0) + 1) } : l));
      return [...ls, { v, qty: "1", cost: v.costPrice ? String(Number(v.costPrice)) : "" }];
    });
    setResults(null);
    setQuery("");
    setError(null);
    scanRef.current?.focus();
  }

  function search(e: { preventDefault(): void }) {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    startSearch(async () => {
      const found = await searchPurchaseVariants(query);
      const code = query.trim().toUpperCase();
      const exact = found.find((f) => f.sku.toUpperCase() === code || f.barcode.toUpperCase() === code);
      if (exact) return add(exact);
      setResults(found);
      if (found.length === 0) setError("Nothing found. Add the product first, then come back.");
    });
  }

  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const lineTotal = (l: Line) => {
    const q = Number.parseInt(l.qty, 10);
    const c = paise(l.cost);
    return Number.isFinite(q) && c !== null ? q * c : null;
  };
  const total = lines.reduce((s, l) => s + (lineTotal(l) ?? 0), 0);
  const pieces = lines.reduce((s, l) => s + (Number.parseInt(l.qty, 10) || 0), 0);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startSave(async () => {
      const res = await createPurchase({
        supplier,
        billNo,
        billDate,
        note,
        items: lines.map((l) => ({ variantId: l.v.variantId, qty: l.qty, cost: l.cost })),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`Purchase saved. ${res.pieces} piece${res.pieces === 1 ? "" : "s"} added to stock.`);
      router.push(`/products/purchases/${res.id}?saved=1`);
    });
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3" aria-label="Supplier bill">
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="supplier" className="text-base">Supplier *</Label>
          <Input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Ravi Textiles" className="h-12 text-base" maxLength={120} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-no" className="text-base">Supplier bill no.</Label>
          <Input id="bill-no" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="e.g. 221" className="h-12 text-base" maxLength={60} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-date" className="text-base">Bill date *</Label>
          <DateField id="bill-date" label="Bill date" value={billDate} max={today()} onChange={setBillDate} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="purchase-note" className="text-base">Note</Label>
          <Input id="purchase-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" className="h-12 text-base" maxLength={300} />
        </div>
      </section>

      <section aria-label="Items on the bill" className="space-y-3">
        <h2 className="text-lg font-semibold">Items</h2>
        <div role="search" className="flex gap-2">
          <Input
            ref={scanRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") search(e);
            }}
            placeholder="Scan barcode, or type a name"
            aria-label="Scan or search item"
            className="h-12 flex-1 text-base"
            autoComplete="off"
          />
          <Button type="button" variant="outline" className="h-12 px-5 text-base" disabled={searching || !query.trim()} onClick={search}>
            {searching ? "…" : "Find"}
          </Button>
        </div>
        {results && results.length > 0 && (
          <ul className="divide-y rounded-xl border" aria-label="Matching items">
            {results.map((r) => (
              <li key={r.variantId}>
                <button type="button" onClick={() => add(r)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-muted">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{r.productName}</span>
                    <span className="block text-sm text-muted-foreground">
                      {[r.color, r.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{r.sku}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{r.stockQty} in stock</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {lines.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">Scan or find each item on the supplier bill.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card" aria-label="Purchase lines">
            {lines.map((l, i) => {
              const t = lineTotal(l);
              const label = [l.v.productName, l.v.color, l.v.size].filter(Boolean).join(" ");
              return (
                <li key={l.v.variantId} className="grid grid-cols-[1fr_auto] items-end gap-3 p-3 sm:grid-cols-[1fr_6rem_8rem_7rem_auto]">
                  <div className="col-span-2 min-w-0 sm:col-span-1 sm:self-center">
                    <p className="truncate font-medium">{l.v.productName}</p>
                    <p className="text-sm text-muted-foreground">
                      {[l.v.color, l.v.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{l.v.sku}</span>
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:contents">
                    <div className="space-y-1">
                      <Label htmlFor={`qty-${i}`} className="text-xs text-muted-foreground">Qty</Label>
                      <Input id={`qty-${i}`} aria-label={`Quantity for ${label}`} value={l.qty} onChange={(e) => set(i, { qty: e.target.value.replace(/\D/g, "") })} inputMode="numeric" className="h-12 text-base tabular-nums" />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`cost-${i}`} className="text-xs text-muted-foreground">Cost each ₹</Label>
                      <Input id={`cost-${i}`} aria-label={`Cost each for ${label}`} value={l.cost} onChange={(e) => set(i, { cost: e.target.value })} inputMode="decimal" placeholder="0" className="h-12 text-base tabular-nums" />
                    </div>
                    <div className="space-y-1 text-right">
                      <p className="text-xs text-muted-foreground">Amount</p>
                      <p className="flex h-12 items-center justify-end font-medium tabular-nums">{t === null ? "—" : money.format(t / 100)}</p>
                    </div>
                  </div>
                  <Button type="button" variant="ghost" className="size-12 self-end" aria-label={`Remove ${label}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    <Trash2 className="size-5" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>
      )}

      <div className="sticky bottom-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 p-3 shadow-md backdrop-blur md:bottom-4">
        <p className="text-base">
          <span className="font-semibold tabular-nums" data-testid="purchase-total">{money.format(total / 100)}</span>
          <span className="text-muted-foreground"> · {lines.length} item{lines.length === 1 ? "" : "s"} · {pieces} pc{pieces === 1 ? "" : "s"}</span>
        </p>
        <Button type="submit" className="h-12 px-6 text-base" disabled={saving || lines.length === 0}>
          {saving ? "Saving…" : "Save purchase"}
        </Button>
      </div>
    </form>
  );
}
