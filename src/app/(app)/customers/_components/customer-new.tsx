"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createCustomer } from "../actions";

export function CustomerNew() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ text: string; existingId?: string } | null>(null);
  const [form, setForm] = useState({ phone: "", name: "", address: "", notes: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createCustomer(form);
      if (!res.ok) return setError({ text: res.error, existingId: res.existingId });
      toast.success("Customer added");
      router.push(`/customers/${res.id}`);
    });
  }

  return (
    <form onSubmit={save} className="max-w-xl space-y-4 rounded-xl border bg-card p-4">
      <div className="space-y-1.5">
        <Label htmlFor="c-phone" className="text-base">Phone *</Label>
        <Input id="c-phone" value={form.phone} onChange={set("phone")} inputMode="tel" autoComplete="off" placeholder="10 digits" className="h-12 text-base" required autoFocus />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="c-name" className="text-base">Name</Label>
        <Input id="c-name" value={form.name} onChange={set("name")} maxLength={80} className="h-12 text-base" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="c-address" className="text-base">Address</Label>
        <Textarea id="c-address" value={form.address} onChange={set("address")} maxLength={200} rows={2} className="text-base" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="c-notes" className="text-base">Notes</Label>
        <Textarea id="c-notes" value={form.notes} onChange={set("notes")} maxLength={500} rows={2} placeholder="e.g. Likes silk sarees, blouse size 38" className="text-base" />
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">
          {error.text}{" "}
          {error.existingId && <Link href={`/customers/${error.existingId}`} className="underline">Open this customer</Link>}
        </p>
      )}
      <div className="flex gap-3">
        <Link href="/customers" className="inline-flex h-12 flex-1 items-center justify-center rounded-lg border text-base hover:bg-muted">Cancel</Link>
        <Button type="submit" className="h-12 flex-1 text-base" disabled={pending}>{pending ? "Saving…" : "Save customer"}</Button>
      </div>
    </form>
  );
}
