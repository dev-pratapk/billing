"use client";

import { useConfirm } from "@/components/confirm";
import { useEffect, useRef, useState, useTransition } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StockVariant } from "@/lib/products/queries";
import { applyStockCount, currentStock, searchStockVariants } from "../../actions";

/** One counted size/colour. `system` is the stock when it was last checked. */
type Counted = { v: StockVariant; counted: number; system: number };

const KEY = "vgr-stock-count"; // kept on this device until applied, so a reload loses nothing

function load(): Counted[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function CountScreen() {
  const confirm = useConfirm();
  // Loaded without server rendering (count-screen-lazy), so the saved count is read straight away
  const [items, setItems] = useState<Counted[]>(load);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StockVariant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [searching, startSearch] = useTransition();
  const [applying, startApply] = useTransition();
  const scanRef = useRef<HTMLInputElement>(null);

  // Refresh system quantities for a restored count (items may have sold meanwhile)
  useEffect(() => {
    const ids = load().map((c) => c.v.variantId);
    if (!ids.length) return;
    currentStock(ids).then((fresh) =>
      setItems((cs) => cs.map((c) => (c.v.variantId in fresh ? { ...c, system: fresh[c.v.variantId] } : c))),
    );
  }, []);
  useEffect(() => {
    try {
      if (items.length) localStorage.setItem(KEY, JSON.stringify(items));
      else localStorage.removeItem(KEY);
    } catch {
      /* private window: the count only lives on this page */
    }
  }, [items]);

  function add(v: StockVariant) {
    setItems((cs) => {
      const i = cs.findIndex((c) => c.v.variantId === v.variantId);
      if (i >= 0) {
        const bumped = { ...cs[i], counted: cs[i].counted + 1 };
        return [bumped, ...cs.filter((_, j) => j !== i)];
      }
      return [{ v, counted: 1, system: v.stockQty }, ...cs];
    });
    setResults(null);
    setQuery("");
    setError(null);
    setConfirming(false);
    scanRef.current?.focus();
  }

  function search(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    startSearch(async () => {
      const found = await searchStockVariants(query);
      const code = query.trim().toUpperCase();
      const exact = found.find((f) => f.sku.toUpperCase() === code || f.barcode.toUpperCase() === code);
      if (exact) return add(exact);
      setResults(found);
      if (found.length === 0) setError("Nothing found. Check the barcode or try the name.");
    });
  }

  const setCount = (id: string, n: number) => {
    setConfirming(false);
    setItems((cs) => cs.map((c) => (c.v.variantId === id ? { ...c, counted: Math.max(0, Math.min(999_999, n)) } : c)));
  };
  const differ = items.filter((c) => c.counted !== c.system);
  const pieces = items.reduce((s, c) => s + c.counted, 0);

  function apply() {
    setError(null);
    startApply(async () => {
      const res = await applyStockCount({ items: items.map((c) => ({ variantId: c.v.variantId, counted: c.counted })) });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(
        res.changed === 0 ? "Count matched. Nothing to correct." : `Stock corrected for ${res.changed} item${res.changed === 1 ? "" : "s"}. ${res.same} already matched.`,
      );
      setItems([]);
      setConfirming(false);
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={search} role="search" className="flex gap-2">
        <Input
          ref={scanRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Scan each piece (each scan adds 1), or type a name"
          aria-label="Scan or search"
          className="h-14 flex-1 text-lg"
          autoComplete="off"
          autoFocus
        />
        <Button type="submit" variant="outline" className="h-14 px-5 text-base" disabled={searching || !query.trim()}>
          {searching ? "…" : "Find"}
        </Button>
      </form>

      {results && results.length > 0 && (
        <ul className="divide-y rounded-xl border" aria-label="Matching items">
          {results.map((r) => (
            <li key={r.variantId}>
              <button type="button" onClick={() => add(r)} className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-muted">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.productName}</span>
                  <span className="block text-sm text-muted-foreground">
                    {[r.color, r.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{r.sku}</span>
                  </span>
                </span>
                <span className="shrink-0 text-sm text-muted-foreground">Add to count</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          Count one shelf or the whole shop. Only the items you count are corrected; everything else stays as it is.
        </p>
      ) : (
        <section aria-label="Counted items" className="space-y-3">
          <ul className="divide-y rounded-xl border bg-card">
            {items.map((c) => {
              const diff = c.counted - c.system;
              const label = [c.v.productName, c.v.color, c.v.size].filter(Boolean).join(" ");
              return (
                <li key={c.v.variantId} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-medium">{c.v.productName}</p>
                    <p className="text-sm text-muted-foreground">
                      {[c.v.color, c.v.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{c.v.sku}</span>
                    </p>
                    <p className="text-sm">
                      System {c.system} ·{" "}
                      <span
                        data-testid="count-diff"
                        className={`font-semibold ${diff === 0 ? "text-muted-foreground" : diff < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}
                      >
                        {diff === 0 ? "matches" : diff > 0 ? `${diff} more` : `${-diff} missing`}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" className="size-12" aria-label={`One less ${label}`} onClick={() => setCount(c.v.variantId, c.counted - 1)}>
                      <Minus className="size-5" />
                    </Button>
                    <Input
                      aria-label={`Counted for ${label}`}
                      value={c.counted}
                      onChange={(e) => setCount(c.v.variantId, Number(e.target.value.replace(/\D/g, "")) || 0)}
                      inputMode="numeric"
                      className="h-12 w-20 text-center text-base tabular-nums"
                    />
                    <Button type="button" variant="outline" className="size-12" aria-label={`One more ${label}`} onClick={() => setCount(c.v.variantId, c.counted + 1)}>
                      <Plus className="size-5" />
                    </Button>
                    <Button type="button" variant="ghost" className="size-12" aria-label={`Take ${label} off the count`} onClick={() => setItems((cs) => cs.filter((x) => x.v.variantId !== c.v.variantId))}>
                      <Trash2 className="size-5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {items.length > 0 && (
        <div className="sticky bottom-20 space-y-3 rounded-xl border bg-background/95 p-3 shadow-md backdrop-blur md:bottom-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base">
              {items.length} item{items.length === 1 ? "" : "s"} · {pieces} pc{pieces === 1 ? "" : "s"} counted ·{" "}
              <span className="font-semibold">{differ.length} to correct</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-12 px-4 text-base"
                onClick={async () => {
                  if (await confirm({ title: "Throw away this count?", description: "Nothing will be changed.", confirmLabel: "Throw away", destructive: true })) setItems([]);
                }}
              >
                Start over
              </Button>
              <Button type="button" className="h-12 px-5 text-base" disabled={applying} onClick={() => setConfirming(true)}>
                Apply count
              </Button>
            </div>
          </div>
          {confirming && (
            <div role="alertdialog" aria-label="Apply the count?" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-600/40 bg-amber-500/10 p-3">
              <p className="text-base">
                {differ.length === 0
                  ? "Everything counted matches. Apply to finish the count."
                  : `Stock will be set to your count for ${differ.length} item${differ.length === 1 ? "" : "s"}. The system is checked again when you apply.`}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" className="h-12 text-base" onClick={() => setConfirming(false)}>Not yet</Button>
                <Button type="button" className="h-12 px-5 text-base" disabled={applying} onClick={apply}>
                  {applying ? "Applying…" : "Yes, apply"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
