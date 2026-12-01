"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateCustomer } from "../actions";

/** Customer details with an Edit button that opens the form in place. */
export function CustomerEdit({
  customer,
}: {
  customer: { id: string; name: string | null; phone: string; address: string | null; notes: string | null };
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: customer.name ?? "", address: customer.address ?? "", notes: customer.notes ?? "" });

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updateCustomer({ id: customer.id, ...form });
      if (!res.ok) return setError(res.error);
      toast.success("Customer saved");
      setEditing(false);
      router.refresh();
    });
  }

  if (!editing) {
    return (
      <section aria-label="Customer details" className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-card p-4">
        <dl className="grid gap-1 text-base">
          <div><dt className="sr-only">Address</dt><dd>{customer.address ?? <span className="text-muted-foreground">No address</span>}</dd></div>
          {customer.notes && <div><dt className="sr-only">Notes</dt><dd className="text-muted-foreground">Notes: {customer.notes}</dd></div>}
        </dl>
        <Button variant="outline" className="h-12 text-base" onClick={() => setEditing(true)}>Edit details</Button>
      </section>
    );
  }

  return (
    <form onSubmit={save} className="mb-6 space-y-4 rounded-xl border bg-card p-4" aria-label="Edit customer">
      <div className="space-y-1.5">
        <Label htmlFor="cust-name" className="text-base">Name</Label>
        <Input id="cust-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-12 text-base" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cust-phone" className="text-base">Phone</Label>
        <Input id="cust-phone" value={customer.phone} disabled className="h-12 text-base" />
        <p className="text-sm text-muted-foreground">The phone number finds the customer at billing, so it can&apos;t be changed.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cust-address" className="text-base">Address</Label>
        <Textarea id="cust-address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="text-base" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cust-notes" className="text-base">Notes</Label>
        <Textarea id="cust-notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="text-base" placeholder="e.g. prefers cotton, blouse size 38" />
      </div>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" className="h-12 text-base sm:px-8" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="outline" className="h-12 text-base" onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </form>
  );
}
