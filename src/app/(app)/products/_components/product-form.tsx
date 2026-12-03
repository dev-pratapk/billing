"use client";

import { NativeSelect } from "@/components/ui/native-select";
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
import { createProduct, updateProduct } from "../actions";

type Category = { id: string; name: string };

export type ProductFormInitial = {
  id: string;
  name: string;
  categoryId: string | null;
  description: string | null;
  isActive: boolean;
  variants: {
    id: string;
    sku: string;
    size: string | null;
    color: string | null;
    mrp: string | null;
    sellingPrice: string;
    costPrice: string | null;
    stockQty: number;
    lowStockThreshold: number | null;
    isActive: boolean;
    /** The item's own barcode; equals sku when it has no maker's barcode. */
    barcode: string;
  }[];
};

type VariantRow = {
  key: number;
  id: string; // "" for a new row
  sku: string;
  stockQty: number | null;
  isActive: boolean;
  size: string;
  color: string;
  mrp: string;
  sellingPrice: string;
  costPrice: string;
  openingStock: string;
  lowStockThreshold: string;
  /** Maker's barcode, "" = use the VGR code. */
  barcode: string;
};

const blankVariant = (key: number): VariantRow => ({
  key,
  id: "",
  sku: "",
  stockQty: null,
  isActive: true,
  size: "",
  color: "",
  mrp: "",
  sellingPrice: "",
  costPrice: "",
  openingStock: "",
  lowStockThreshold: "",
  barcode: "",
});

export function ProductForm({
  categories,
  initial,
  copyFrom,
}: {
  categories: Category[];
  initial?: ProductFormInitial;
  /** "Copy product": start a new product from this one (no stock, codes or barcodes). */
  copyFrom?: ProductFormInitial;
}) {
  const editing = Boolean(initial);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(initial?.name ?? (copyFrom ? `${copyFrom.name} (copy)` : ""));
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? copyFrom?.categoryId ?? "");
  const [description, setDescription] = useState(initial?.description ?? copyFrom?.description ?? "");
  const [productActive, setProductActive] = useState(initial?.isActive ?? true);
  const [nextKey, setNextKey] = useState(100);
  const [variants, setVariants] = useState<VariantRow[]>(
    initial
      ? initial.variants.map((v, i) => ({
          key: i + 1,
          id: v.id,
          sku: v.sku,
          stockQty: v.stockQty,
          isActive: v.isActive,
          size: v.size ?? "",
          color: v.color ?? "",
          mrp: v.mrp ?? "",
          sellingPrice: v.sellingPrice,
          costPrice: v.costPrice ?? "",
          openingStock: "",
          lowStockThreshold: v.lowStockThreshold?.toString() ?? "",
          barcode: v.barcode !== v.sku ? v.barcode : "",
        }))
      : copyFrom
        ? copyFrom.variants
            .filter((v) => v.isActive)
            .map((v, i) => ({
              ...blankVariant(i + 1),
              size: v.size ?? "",
              color: v.color ?? "",
              mrp: v.mrp ?? "",
              sellingPrice: v.sellingPrice,
              costPrice: v.costPrice ?? "",
              lowStockThreshold: v.lowStockThreshold?.toString() ?? "",
            }))
        : [blankVariant(1)],
  );

  function updateVariant(key: number, field: keyof VariantRow, value: string | boolean) {
    setVariants((rows) => rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  }

  function removeVariant(key: number) {
    setVariants((rows) => rows.filter((r) => r.key !== key));
  }

  function addVariant() {
    setVariants((rows) => [...rows, blankVariant(nextKey)]);
    setNextKey((k) => k + 1);
  }

  /** Sizes × colours helper: adds every combination not already in the list. */
  function addCombinations(rows: Omit<VariantRow, "key">[]) {
    setVariants((current) => {
      const have = new Set(current.map((r) => `${r.color.trim().toLowerCase()}|${r.size.trim().toLowerCase()}`));
      const fresh = rows.filter((r) => !have.has(`${r.color.trim().toLowerCase()}|${r.size.trim().toLowerCase()}`));
      // An untouched blank first row is replaced, not kept empty
      const keep = current.filter((r) => r.id || r.color.trim() || r.size.trim() || r.sellingPrice.trim());
      return [...keep, ...fresh.map((r, i) => ({ ...r, key: nextKey + i }))];
    });
    setNextKey((k) => k + rows.length);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const payload = JSON.stringify({
      name,
      categoryId,
      description,
      isActive: productActive,
      variants: variants.map((v) => ({
        id: v.id,
        isActive: v.isActive,
        size: v.size,
        color: v.color,
        mrp: v.mrp,
        sellingPrice: v.sellingPrice,
        costPrice: v.costPrice,
        openingStock: editing ? "" : v.openingStock,
        lowStockThreshold: v.lowStockThreshold,
        barcode: v.barcode,
      })),
    });
    startTransition(async () => {
      if (initial) {
        const res = await updateProduct(initial.id, payload);
        if (!res.ok) return setError(res.error);
        toast.success(`${name.trim()} saved`);
      } else {
        const res = await createProduct(payload);
        if (!res.ok) return setError(res.error);
        const newId = res.productId;
        toast.success(`${name.trim()} saved`, {
          description: `Barcodes: ${res.skus.join(", ")}`,
          action: { label: "Print labels", onClick: () => router.push(`/products/labels?product=${newId}`) },
          duration: 10_000,
        });
      }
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
          <NativeSelect
            id="category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </NativeSelect>
          {categories.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No categories yet. <Link href="/settings?tab=categories" className="underline">Add them in Settings</Link>.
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
        {editing && (
          <label className="flex items-center gap-3 text-base">
            <input
              type="checkbox"
              checked={productActive}
              onChange={(e) => setProductActive(e.target.checked)}
              className="size-5"
            />
            Show in product list and billing
          </label>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Sizes and colours</h2>
          <Badge variant="secondary">{variants.length} row{variants.length === 1 ? "" : "s"}</Badge>
        </div>

        {variants.map((v, i) => (
          <VariantCard
            key={v.key}
            index={i}
            row={v}
            editing={editing}
            canRemove={variants.length > 1 && !v.id}
            onChange={(field, value) => updateVariant(v.key, field, value)}
            onRemove={() => removeVariant(v.key)}
          />
        ))}

        <Button type="button" variant="outline" className="h-12 w-full text-base" onClick={addVariant}>
          <Plus className="size-5" />
          Add another size or colour
        </Button>
        <SizeColourGrid editing={editing} onAdd={addCombinations} />
        {editing && (
          <p className="text-sm text-muted-foreground">
            Stock is changed on the Stock screen, so every change is recorded. A new size or colour starts at 0.
          </p>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-base font-medium text-destructive">
          {error}
        </p>
      )}

      <div className="sticky bottom-20 flex gap-3 rounded-xl border bg-background/95 p-2 shadow-md backdrop-blur md:bottom-4">
        <Button type="button" variant="outline" className="h-14 flex-1 text-base" onClick={() => router.push("/products")}>
          Cancel
        </Button>
        <Button type="submit" className="h-14 flex-1 text-base" disabled={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : "Save product"}
        </Button>
      </div>
    </form>
  );
}

function VariantCard({
  index,
  row,
  editing,
  canRemove,
  onChange,
  onRemove,
}: {
  index: number;
  row: VariantRow;
  editing: boolean;
  canRemove: boolean;
  onChange: (field: keyof VariantRow, value: string | boolean) => void;
  onRemove: () => void;
}) {
  const isExisting = Boolean(row.id);
  return (
    <div className={`space-y-4 rounded-xl border bg-card p-4 ${row.isActive ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          Variant {index + 1}
          {isExisting && <span className="ml-2 font-mono text-xs text-muted-foreground">{row.sku}</span>}
        </p>
        {isExisting && editing ? (
          <label className="flex items-center gap-2 text-base">
            <input
              type="checkbox"
              checked={row.isActive}
              onChange={(e) => onChange("isActive", e.target.checked)}
              className="size-5"
            />
            Selling
          </label>
        ) : (
          canRemove && (
            <Button type="button" variant="ghost" className="h-10" aria-label={`Remove variant ${index + 1}`} onClick={onRemove}>
              <Trash2 className="size-5" />
              Remove
            </Button>
          )
        )}
      </div>

      {isExisting && row.stockQty !== null && (
        <p className="text-base">
          In stock: <span className="font-semibold tabular-nums">{row.stockQty} pcs</span>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Colour" value={row.color} onChange={(x) => onChange("color", x)} placeholder="Red" />
        <Field label="Size (optional)" value={row.size} onChange={(x) => onChange("size", x)} placeholder="Free / M" />
        <Field label="Selling price ₹ *" value={row.sellingPrice} onChange={(x) => onChange("sellingPrice", x)} inputMode="decimal" required />
        <Field label="MRP ₹" value={row.mrp} onChange={(x) => onChange("mrp", x)} inputMode="decimal" />
        <Field label="Cost price ₹" value={row.costPrice} onChange={(x) => onChange("costPrice", x)} inputMode="decimal" />
        {!editing && (
          <Field label="Opening stock" value={row.openingStock} onChange={(x) => onChange("openingStock", x)} inputMode="numeric" />
        )}
        <Field label="Low-stock alert at" value={row.lowStockThreshold} onChange={(x) => onChange("lowStockThreshold", x)} inputMode="numeric" placeholder="Shop default" />
        <Field
          label="Barcode on the item (optional)"
          value={row.barcode}
          onChange={(x) => onChange("barcode", x)}
          placeholder={row.sku ? `Empty = ${row.sku}` : "Scan it if it has one"}
          noEnterSubmit
        />
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
  required,
  noEnterSubmit,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  required?: boolean;
  /** Barcode scanners press Enter after the code; don't submit the form then. */
  noEnterSubmit?: boolean;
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
        onKeyDown={noEnterSubmit ? (e) => e.key === "Enter" && e.preventDefault() : undefined}
        className="h-12 text-base"
      />
    </div>
  );
}

/** "Add many": colours × sizes with one price, made into rows in one tap. */
function SizeColourGrid({ editing, onAdd }: { editing: boolean; onAdd: (rows: Omit<VariantRow, "key">[]) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ colours: "", sizes: "", price: "", mrp: "", cost: "", stock: "" });
  const split = (t: string) => [...new Set(t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];
  const colours = split(f.colours);
  const sizes = split(f.sizes);
  const combos = (colours.length || 1) * (sizes.length || 1);
  const canAdd = (colours.length > 0 || sizes.length > 0) && f.price.trim() !== "";

  function add() {
    const rows: Omit<VariantRow, "key">[] = [];
    for (const c of colours.length ? colours : [""]) {
      for (const z of sizes.length ? sizes : [""]) {
        rows.push({
          id: "", sku: "", stockQty: null, isActive: true, size: z, color: c, mrp: f.mrp, sellingPrice: f.price,
          costPrice: f.cost, openingStock: editing ? "" : f.stock, lowStockThreshold: "", barcode: "",
        });
      }
    }
    onAdd(rows);
    setOpen(false);
    setF({ colours: "", sizes: "", price: "", mrp: "", cost: "", stock: "" });
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" className="h-12 w-full text-base" onClick={() => setOpen(true)}>
        <Plus className="size-5" /> Add many sizes and colours at once
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-xl border border-dashed bg-muted/30 p-4" role="group" aria-label="Add many sizes and colours">
      <p className="font-medium">Add many sizes and colours</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Colours (comma between)" value={f.colours} onChange={(x) => setF({ ...f, colours: x })} placeholder="Red, Green, Navy" />
        <Field label="Sizes (comma between)" value={f.sizes} onChange={(x) => setF({ ...f, sizes: x })} placeholder="S, M, L, XL" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Selling price ₹ *" value={f.price} onChange={(x) => setF({ ...f, price: x })} inputMode="decimal" />
        <Field label="MRP ₹" value={f.mrp} onChange={(x) => setF({ ...f, mrp: x })} inputMode="decimal" />
        <Field label="Cost price ₹" value={f.cost} onChange={(x) => setF({ ...f, cost: x })} inputMode="decimal" />
        {!editing && <Field label="Opening stock (each)" value={f.stock} onChange={(x) => setF({ ...f, stock: x })} inputMode="numeric" />}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-12 text-base" disabled={!canAdd} onClick={add}>
          Add {canAdd ? combos : ""} row{combos === 1 ? "" : "s"}
        </Button>
        <Button type="button" variant="outline" className="h-12 text-base" onClick={() => setOpen(false)}>Close</Button>
      </div>
      <p className="text-sm text-muted-foreground">Rows that are already in the list are not added again. You can change any row after.</p>
    </div>
  );
}
