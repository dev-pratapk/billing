"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createProduct } from "../actions";

type Category = { id: string; name: string };

type VariantRow = {
  key: number;
  size: string;
  color: string;
  mrp: string;
  sellingPrice: string;
  costPrice: string;
  openingStock: string;
  lowStockThreshold: string;
};

const blankVariant = (key: number): VariantRow => ({
  key,
  size: "",
  color: "",
  mrp: "",
  sellingPrice: "",
  costPrice: "",
  openingStock: "",
  lowStockThreshold: "",
});

export function ProductForm({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [nextKey, setNextKey] = useState(2);
  const [variants, setVariants] = useState<VariantRow[]>([blankVariant(1)]);

  function updateVariant(key: number, field: keyof VariantRow, value: string) {
    setVariants((rows) => rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  }

  function removeVariant(key: number) {
    setVariants((rows) => rows.filter((r) => r.key !== key));
  }

  function addVariant() {
    setVariants((rows) => [...rows, blankVariant(nextKey)]);
    setNextKey((k) => k + 1);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const payload = JSON.stringify({
      name,
      categoryId,
      description,
      variants: variants.map((v) => ({
        size: v.size,
        color: v.color,
        mrp: v.mrp,
        sellingPrice: v.sellingPrice,
        costPrice: v.costPrice,
        openingStock: v.openingStock,
        lowStockThreshold: v.lowStockThreshold,
      })),
    });
    startTransition(async () => {
      const res = await createProduct(payload);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`${name.trim()} saved`, {
        description: `Barcodes: ${res.skus.join(", ")}`,
      });
      router.push("/products");
      router.refresh();
    });
  }

  const inputClass = "h-12 text-base";

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Product</h2>
        <div className="space-y-2">
          <Label htmlFor="name" className="text-base">Name</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Kanchi Cotton Saree"
            className={inputClass}
            required
            maxLength={120}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="category" className="text-base">Category</Label>
          <select
            id="category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="h-12 w-full rounded-lg border bg-background px-3 text-base"
          >
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {categories.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No categories yet. <Link href="/settings" className="underline">Add them in Settings</Link>.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="description" className="text-base">Description (optional)</Label>
          <Textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="text-base"
            rows={2}
            maxLength={500}
          />
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Sizes and colours</h2>
          <Badge variant="secondary">{variants.length} row{variants.length === 1 ? "" : "s"}</Badge>
        </div>

        {variants.map((v, i) => (
          <div key={v.key} className="space-y-4 rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between">
              <p className="font-medium">Variant {i + 1}</p>
              {variants.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10"
                  aria-label={`Remove variant ${i + 1}`}
                  onClick={() => removeVariant(v.key)}
                >
                  <Trash2 className="size-5" />
                  Remove
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Colour" value={v.color} onChange={(x) => updateVariant(v.key, "color", x)} placeholder="Red" />
              <Field label="Size (optional)" value={v.size} onChange={(x) => updateVariant(v.key, "size", x)} placeholder="Free / M" />
              <Field label="Selling price ₹ *" value={v.sellingPrice} onChange={(x) => updateVariant(v.key, "sellingPrice", x)} inputMode="decimal" required />
              <Field label="MRP ₹" value={v.mrp} onChange={(x) => updateVariant(v.key, "mrp", x)} inputMode="decimal" />
              <Field label="Cost price ₹" value={v.costPrice} onChange={(x) => updateVariant(v.key, "costPrice", x)} inputMode="decimal" />
              <Field label="Opening stock" value={v.openingStock} onChange={(x) => updateVariant(v.key, "openingStock", x)} inputMode="numeric" />
              <Field label="Low-stock alert at" value={v.lowStockThreshold} onChange={(x) => updateVariant(v.key, "lowStockThreshold", x)} inputMode="numeric" placeholder="Shop default" />
            </div>
          </div>
        ))}

        <Button
          type="button"
          variant="outline"
          className="h-12 w-full text-base"
          onClick={addVariant}
        >
          <Plus className="size-5" />
          Add another size or colour
        </Button>
      </section>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-base font-medium text-destructive">
          {error}
        </p>
      )}

      <div className="sticky bottom-20 md:bottom-4 flex gap-3 rounded-xl bg-background/95 p-2 backdrop-blur">
        <Button type="button" variant="outline" className="h-14 flex-1 text-base" onClick={() => router.push("/products")}>
          Cancel
        </Button>
        <Button type="submit" className="h-14 flex-1 text-base" disabled={pending}>
          {pending ? "Saving…" : "Save product"}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm">{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        required={required}
        className="h-12 text-base"
      />
    </div>
  );
}
