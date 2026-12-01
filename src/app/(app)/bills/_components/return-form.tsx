"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPaise } from "@/lib/billing/money";
import { refundFor } from "@/lib/returns/calc";
import { recordReturn } from "../../_actions/returns";

type Item = { id: string; name: string; qty: number; returnedQty: number; lineTotalPaise: number };

/** Shows the return form: pick a quantity per item, see the refund, record it. */
export function ReturnForm({
  invoiceId,
  items,
  grandTotalPaise,
  subtotalPaise,
}: {
  invoiceId: string;
  items: Item[];
  grandTotalPaise: number;
  subtotalPaise: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"cash" | "upi" | "card">("cash");
  const [note, setNote] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});

  const estimate = useMemo(
    () =>
      items.reduce((sum, it) => {
        const q = qty[it.id] ?? 0;
        if (q < 1) return sum;
        return (
          sum +
          refundFor({
            lineTotal: it.lineTotalPaise,
            qty: it.qty,
            returnQty: q,
            grandTotal: grandTotalPaise,
            subtotal: subtotalPaise,
          })
        );
      }, 0),
    [items, qty, grandTotalPaise, subtotalPaise],
  );

  const returnable = items.filter((it) => it.qty - it.returnedQty > 0);

  function setItemQty(id: string, value: number, max: number) {
    setQty((q) => ({ ...q, [id]: Math.min(Math.max(0, value), max) }));
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await recordReturn({ invoiceId, refundMode: mode, note, quantities: qty });
      if (!res.ok) return setError(res.error);
      toast.success(`Return recorded. Refund ${formatPaise(Math.round(Number(res.refundAmount) * 100))}`);
      setQty({});
      setNote("");
      router.refresh();
    });
  }

  if (returnable.length === 0) {
    return <p className="text-base text-muted-foreground">Everything on this bill has already been returned.</p>;
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <ul className="divide-y rounded-lg border">
        {returnable.map((it) => {
          const left = it.qty - it.returnedQty;
          return (
            <li key={it.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="truncate text-base">{it.name}</p>
                <p className="text-sm text-muted-foreground">{left} of {it.qty} can still be returned</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Label htmlFor={`ret-${it.id}`} className="sr-only">Return quantity for {it.name}</Label>
                <Input
                  id={`ret-${it.id}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={left}
                  value={qty[it.id] ?? 0}
                  onChange={(e) => setItemQty(it.id, Number(e.target.value) || 0, left)}
                  className="h-12 w-20 text-center text-base"
                />
              </div>
            </li>
          );
        })}
      </ul>

      <fieldset className="space-y-2">
        <Label className="text-base">Refund paid by</Label>
        <div className="grid grid-cols-3 gap-2">
          {(["cash", "upi", "card"] as const).map((m) => (
            <label key={m} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border text-base uppercase has-[:checked]:border-primary has-[:checked]:bg-primary/10">
              <input type="radio" name="refundMode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
              {m}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="return-note" className="text-base">Reason (optional)</Label>
        <Input id="return-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="h-12 text-base" placeholder="e.g. size too small" />
      </div>

      <div className="flex items-center justify-between rounded-lg bg-muted p-3 text-base">
        <span>Refund to give</span>
        <span className="text-lg font-semibold tabular-nums">{formatPaise(estimate)}</span>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={pending || estimate === 0}>
        {pending ? "Recording…" : "Record return"}
      </Button>
    </form>
  );
}
