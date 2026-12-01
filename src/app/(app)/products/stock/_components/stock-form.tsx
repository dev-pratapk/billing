"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Tag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changeStock, searchStockVariants } from "../actions";
import type { StockVariant } from "@/lib/products/queries";

type Kind = "in" | "return" | "damaged" | "count";

const KINDS: { value: Kind; label: string; hint: string }[] = [
  { value: "in", label: "Stock in", hint: "Supplier delivery. e.g. Supplier Ravi, bill 221" },
  { value: "return", label: "Customer return", hint: "Item came back and is sellable. e.g. Bill VGR-0012" },
  { value: "damaged", label: "Damaged / lost", hint: "Cannot be sold any more. e.g. Torn at the edge" },
  { value: "count", label: "Count correction", hint: "The shelf count is different. e.g. Stock count 1 Dec" },
];

export function StockForm() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StockVariant[] | null>(null);
  const [selected, setSelected] = useState<StockVariant | null>(null);
  const [kind, setKind] = useState<Kind>("in");
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  // After stock in: offer labels for the pieces that just came in
  const [lastIn, setLastIn] = useState<{ variantId: string; name: string; qty: number } | null>(null);
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();
  const scanRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selected) scanRef.current?.focus();
  }, [selected]);

  function search(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    startSearch(async () => {
      const found = await searchStockVariants(query);
      // A scanner sends the exact barcode: pick it straight away.
      const code = query.trim().toUpperCase();
      const exact = found.find((f) => f.sku.toUpperCase() === code || f.barcode.toUpperCase() === code);
      if (exact && found.length === 1) {
        setSelected(exact);
        setResults(null);
        setTimeout(() => qtyRef.current?.focus(), 0);
        return;
      }
      setResults(found);
      if (found.length === 0) setError("Nothing found. Check the barcode or try the name.");
    });
  }

  function choose(v: StockVariant) {
    setSelected(v);
    setResults(null);
    setError(null);
    setTimeout(() => qtyRef.current?.focus(), 0);
  }

  function reset() {
    setSelected(null);
    setQuery("");
    setResults(null);
    setQty("");
    setNote("");
    setError(null);
  }

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    startSave(async () => {
      const res = await changeStock({
        variantId: selected.variantId,
        kind,
        qty,
        direction,
        note,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`${selected.productName}: stock is now ${res.stockQty}`);
      const added = Number.parseInt(qty, 10);
      setLastIn(kind === "in" && added > 0 ? { variantId: selected.variantId, name: [selected.productName, selected.color, selected.size].filter(Boolean).join(" · "), qty: added } : null);
      reset();
    });
  }

  const hint = KINDS.find((k) => k.value === kind)?.hint ?? "";

  return (
    <div className="space-y-6">
      {lastIn && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-600/30 bg-emerald-600/5 p-3">
          <p className="text-base">
            <span className="font-medium">+{lastIn.qty}</span> {lastIn.name}. Stick labels on the new pieces?
          </p>
          <div className="flex gap-2">
            <Link href={`/products/labels?variant=${lastIn.variantId}&qty=${lastIn.qty}`} className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-4 text-base text-primary-foreground">
              <Tag className="size-5" /> Print {lastIn.qty} label{lastIn.qty === 1 ? "" : "s"}
            </Link>
            <Button variant="ghost" className="h-12 text-base" onClick={() => setLastIn(null)}>Not now</Button>
          </div>
        </div>
      )}
      <form onSubmit={search} role="search" className="flex gap-2">
        <Input
          ref={scanRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Scan barcode, or type a name, size or colour"
          aria-label="Scan or search"
          className="h-14 flex-1 text-lg"
          autoComplete="off"
          autoCapitalize="characters"
        />
        <Button type="submit" variant="outline" className="h-14 px-5 text-base" disabled={searching || !query.trim()}>
          {searching ? "…" : "Find"}
        </Button>
      </form>

      {results && results.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {results.map((r) => (
            <li key={r.variantId}>
              <button
                type="button"
                onClick={() => choose(r)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate text-base font-medium">{r.productName}</span>
                  <span className="block text-sm text-muted-foreground">
                    {[r.color, r.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{r.sku}</span>
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">{r.stockQty} pcs</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && !selected && (
        <p role="alert" className="text-base font-medium text-destructive">{error}</p>
      )}

      {selected && (
        <form onSubmit={save} className="space-y-5 rounded-xl border bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{selected.productName}</p>
              <p className="text-sm text-muted-foreground">
                {[selected.color, selected.size].filter(Boolean).join(" · ") || "Standard"} ·{" "}
                <span className="font-mono">{selected.sku}</span>
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-2xl font-semibold tabular-nums">{selected.stockQty}</p>
              <p className="text-xs text-muted-foreground">in stock now</p>
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-base font-medium">What happened?</legend>
            <div className="grid grid-cols-2 gap-2">
              {KINDS.map((k) => (
                <button
                  key={k.value}
                  type="button"
                  aria-pressed={kind === k.value}
                  onClick={() => setKind(k.value)}
                  className={`min-h-14 rounded-lg border px-3 py-2 text-base font-medium transition-colors ${
                    kind === k.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{hint}</p>
          </fieldset>

          {kind === "count" && (
            <div className="grid grid-cols-2 gap-2">
              {(["add", "remove"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={direction === d}
                  onClick={() => setDirection(d)}
                  className={`h-12 rounded-lg border text-base font-medium ${
                    direction === d ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                  }`}
                >
                  {d === "add" ? "Found more than the system" : "Found fewer than the system"}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="stock-qty" className="text-sm">Quantity</Label>
              <Input
                id="stock-qty"
                ref={qtyRef}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                inputMode="numeric"
                placeholder="e.g. 3"
                className="h-14 text-lg"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stock-note" className="text-sm">Note</Label>
              <Input
                id="stock-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Supplier / bill no. / reason"
                className="h-14 text-base"
                required
                maxLength={200}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">
              {error}
            </p>
          )}

          <div className="flex gap-3">
            <Button type="button" variant="outline" className="h-14 flex-1 text-base" onClick={reset}>
              Cancel
            </Button>
            <Button type="submit" className="h-14 flex-1 text-base" disabled={saving}>
              {saving ? "Saving…" : "Save stock change"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
