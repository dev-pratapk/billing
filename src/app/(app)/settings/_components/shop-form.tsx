"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveShopSettings } from "../actions";
import { DEFAULT_WHATSAPP_TEMPLATE } from "@/lib/bill-pdf/whatsapp";

type Shop = {
  shopName: string | null;
  address: string | null;
  phone1: string | null;
  phone2: string | null;
  billPrefix: string;
  billFooter: string | null;
  billTagline: string | null;
  whatsappTemplate: string | null;
  lowStockDefault: number;
};

export function ShopForm({ shop }: { shop: Shop }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    shopName: shop.shopName ?? "",
    address: shop.address ?? "",
    phone1: shop.phone1 ?? "",
    phone2: shop.phone2 ?? "",
    billPrefix: shop.billPrefix,
    billFooter: shop.billFooter ?? "",
    billTagline: shop.billTagline ?? "",
    // Empty in the database = the standard message: show it, so the owner can read and change it
    whatsappTemplate: shop.whatsappTemplate ?? DEFAULT_WHATSAPP_TEMPLATE,
    lowStockDefault: String(shop.lowStockDefault),
  });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await saveShopSettings(form);
      if (!res.ok) return setError(res.error);
      toast.success("Shop details saved");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border bg-card p-4">
      <Field label="Shop name" value={form.shopName} onChange={set("shopName")} required />
      <div className="space-y-1.5">
        <Label htmlFor="address" className="text-base">Address</Label>
        <Textarea id="address" rows={2} className="text-base" value={form.address} onChange={(e) => set("address")(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone 1" value={form.phone1} onChange={set("phone1")} inputMode="tel" />
        <Field label="Phone 2" value={form.phone2} onChange={set("phone2")} inputMode="tel" />
        <Field label="Bill prefix" value={form.billPrefix} onChange={set("billPrefix")} hint="Used for new bills only, e.g. VGR-0013" />
        <Field label="Low-stock alert at (default)" value={form.lowStockDefault} onChange={set("lowStockDefault")} inputMode="numeric" hint="Used when a colour has no alert level of its own" />
      </div>
      <Field label="Line under the shop name" value={form.billTagline} onChange={set("billTagline")} hint="Shown under the shop name on the A4 bill, e.g. Womens wear · Sarees · Silks · Kurtis. Leave empty for none." />
      <Field label="Bill footer" value={form.billFooter} onChange={set("billFooter")} hint="Printed under the QR code on the 80 mm bill and at the bottom of A4, e.g. Exchange within 7 days with this bill." />
      <div className="space-y-1.5">
        <Label htmlFor="whatsappTemplate" className="text-base">WhatsApp message</Label>
        <Textarea
          id="whatsappTemplate"
          rows={12}
          className="text-base"
          value={form.whatsappTemplate}
          onChange={(e) => set("whatsappTemplate")(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Filled in for each bill: {"{shop}"} shop name, {"{name}"} customer, {"{invoice_no}"} bill number, {"{date}"} date and time,
          {" {items}"} the items, {"{grand_total}"} total, {"{saved}"} &quot;You saved ₹…&quot; (left out when nothing was saved),
          {" {bill_link}"} link to the bill (keep it). *Stars* make text bold on WhatsApp.
        </p>
        <Button type="button" variant="outline" className="h-10" onClick={() => set("whatsappTemplate")(DEFAULT_WHATSAPP_TEMPLATE)}>
          Use the standard message
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>
      )}
      <Button type="submit" className="h-12 w-full text-base sm:w-auto sm:px-8" disabled={pending}>
        {pending ? "Saving…" : "Save shop details"}
      </Button>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  hint,
  inputMode,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-base">{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} required={required} className="h-12 text-base" />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}
