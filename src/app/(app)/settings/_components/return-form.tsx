"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  REFUND_PERMISSION_OPTIONS,
  RETURN_WINDOW_OPTIONS,
  daysToReturnWindow,
} from "@/lib/returns/settings";
import { saveReturnSettings } from "../actions";

export function ReturnForm({
  returnWindowDays,
  refundPermission,
}: {
  returnWindowDays: number | null;
  refundPermission: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [returnWindow, setReturnWindow] = useState(daysToReturnWindow(returnWindowDays));
  const [permission, setPermission] = useState(refundPermission);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await saveReturnSettings({ returnWindow, refundPermission: permission });
      if (!res.ok) return setError(res.error);
      toast.success("Return settings saved");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border bg-card p-4">
      <fieldset className="space-y-2">
        <Label className="text-base">Returns allowed within</Label>
        <p className="text-sm text-muted-foreground">Counted from the bill date. Later returns are refused.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {RETURN_WINDOW_OPTIONS.map((o) => (
            <label key={o.value} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-base has-[:checked]:border-primary has-[:checked]:bg-primary/10">
              <input type="radio" name="returnWindow" value={o.value} checked={returnWindow === o.value} onChange={() => setReturnWindow(o.value)} className="size-4" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <Label className="text-base">Who may give a refund</Label>
        <div className="grid gap-2 sm:grid-cols-2">
          {REFUND_PERMISSION_OPTIONS.map((o) => (
            <label key={o.value} className="flex h-12 cursor-pointer items-center gap-2 rounded-lg border px-3 text-base has-[:checked]:border-primary has-[:checked]:bg-primary/10">
              <input type="radio" name="refundPermission" value={o.value} checked={permission === o.value} onChange={() => setPermission(o.value)} className="size-4" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>
      )}
      <Button type="submit" className="h-12 w-full text-base sm:w-auto sm:px-8" disabled={pending}>
        {pending ? "Saving…" : "Save return settings"}
      </Button>
    </form>
  );
}
