"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { searchLabelItems } from "../actions";
import JsBarcode from "jsbarcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type LabelProduct = {
  id: string;
  name: string;
  variants: {
    id: string;
    sku: string;
    size: string | null;
    color: string | null;
    sellingPrice: string;
    /** MRP printed (struck through) when it is above the selling price. */
    mrp: string | null;
    /** Printed as the barcode: the maker's barcode, or the VGR code. */
    barcode: string;
    stockQty: number;
  }[];
};

type Variant = LabelProduct["variants"][number];
type Picked = { product: { id: string; name: string }; variant: Variant };

type Template = "a4" | "thermal";

const TEMPLATES: Record<Template, { label: string; hint: string; perPage: number }> = {
  a4: { label: "A4 sticker sheet (38 × 21 mm, 65 per sheet)", hint: "Sticker sheet, e.g. 65-up A4", perPage: 65 },
  thermal: { label: "Thermal roll (50 × 25 mm)", hint: "One label per sheet of paper, for a thermal printer", perPage: 1 },
};

/** Print-only CSS for each template. @page sizes are what the printer uses. */
const PRINT_CSS: Record<Template, string> = {
  a4: `
    @page { size: A4; margin: 0; }
    .lbl-sheet { width: 190.5mm; margin: 10.7mm 0 0 9.75mm; display: grid;
      grid-template-columns: repeat(5, 38.1mm); grid-auto-rows: 21.2mm; page-break-after: always; }
    .lbl-sheet:last-child { page-break-after: auto; }
    .lbl { width: 38.1mm; height: 21.2mm; overflow: hidden; padding: 1.2mm 1.5mm; box-sizing: border-box;
      font-family: Arial, sans-serif; color: #000; display: flex; flex-direction: column; justify-content: space-between; }
    .lbl .shop { font-size: 5.5pt; letter-spacing: .3px; }
    .lbl .pname { font-size: 7pt; font-weight: 700; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lbl .vname { font-size: 6pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lbl .top { display: flex; justify-content: space-between; align-items: baseline; gap: 1mm; }
    .lbl .price { font-size: 7.5pt; font-weight: 700; white-space: nowrap; }
    .lbl svg { width: 34mm; height: 6.5mm; display: block; margin: 0 auto; }
    .lbl .code { font-size: 5pt; text-align: center; letter-spacing: .3px; }
    .lbl .vrow { display: flex; justify-content: space-between; align-items: baseline; gap: 1mm; }
    .lbl .mrp { font-size: 5pt; text-decoration: line-through; white-space: nowrap; }`,
  thermal: `
    @page { size: 50mm 25mm; margin: 0; }
    .lbl-sheet { width: 50mm; height: 25mm; page-break-after: always; }
    .lbl { width: 50mm; height: 25mm; overflow: hidden; padding: 1.5mm 2mm; box-sizing: border-box;
      font-family: Arial, sans-serif; color: #000; display: flex; flex-direction: column; justify-content: space-between; }
    .lbl .shop { font-size: 6pt; }
    .lbl .pname { font-size: 8pt; font-weight: 700; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lbl .vname { font-size: 6.5pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lbl .top { display: flex; justify-content: space-between; align-items: baseline; gap: 1mm; }
    .lbl .price { font-size: 9pt; font-weight: 700; white-space: nowrap; }
    .lbl svg { width: 44mm; height: 7mm; display: block; margin: 0 auto; }
    .lbl .code { font-size: 5.5pt; text-align: center; letter-spacing: .3px; }
    .lbl .vrow { display: flex; justify-content: space-between; align-items: baseline; gap: 1mm; }
    .lbl .mrp { font-size: 6pt; text-decoration: line-through; white-space: nowrap; }`,
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export function LabelPrinter({
  initial,
  preselect,
  shopName,
}: {
  initial: LabelProduct[];
  preselect: Record<string, number>;
  shopName: string;
}) {
  const [template, setTemplate] = useState<Template>("a4");
  const [results, setResults] = useState(initial);
  const [query, setQuery] = useState("");
  const [searching, startSearch] = useTransition();
  // Everything picked so far, kept across searches (keyed by variant id)
  const [picked, setPicked] = useState<Record<string, Picked>>(() => {
    const out: Record<string, Picked> = {};
    for (const p of initial) for (const v of p.variants) if (preselect[v.id]) out[v.id] = { product: { id: p.id, name: p.name }, variant: v };
    return out;
  });
  const [copies, setCopies] = useState<Record<string, number>>(preselect);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      startSearch(async () => setResults(await searchLabelItems(query)));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const selected = useMemo(
    () =>
      Object.entries(copies)
        .filter(([id, n]) => n > 0 && picked[id])
        .map(([id, n]) => ({ product: picked[id].product, variant: picked[id].variant, copies: n })),
    [copies, picked],
  );

  const labels = useMemo(
    () =>
      selected.flatMap(({ product, variant, copies: n }) =>
        Array.from({ length: n }, () => ({
          key: `${variant.id}-${Math.random().toString(36).slice(2)}`,
          productName: product.name,
          variantName: [variant.color, variant.size].filter(Boolean).join(" · "),
          price: money.format(Number(variant.sellingPrice)),
          mrp: variant.mrp && Number(variant.mrp) > Number(variant.sellingPrice) ? money.format(Number(variant.mrp)) : null,
          sku: variant.barcode || variant.sku,
        })),
      ),
    [selected],
  );

  const perPage = TEMPLATES[template].perPage;
  const sheets = Array.from({ length: Math.ceil(labels.length / perPage) }, (_, i) =>
    labels.slice(i * perPage, (i + 1) * perPage),
  );

  function setCopy(product: { id: string; name: string }, variant: Variant, n: number) {
    setPicked((p) => (p[variant.id] ? p : { ...p, [variant.id]: { product, variant } }));
    setCopies((c) => ({ ...c, [variant.id]: Math.max(0, Math.min(500, n)) }));
  }

  return (
    <div className="space-y-6">
      <style>{PRINT_CSS[template]}</style>

      <div className="space-y-4 print:hidden">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="template" className="text-base font-medium">Label size</label>
            <select
              id="template"
              value={template}
              onChange={(e) => setTemplate(e.target.value as Template)}
              className="h-12 w-full rounded-lg border bg-background px-3 text-base"
            >
              <option value="a4">{TEMPLATES.a4.label}</option>
              <option value="thermal">{TEMPLATES.thermal.label}</option>
            </select>
            <p className="text-sm text-muted-foreground">{TEMPLATES[template].hint}</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="search-labels" className="text-base font-medium">Find an item</label>
            <Input
              id="search-labels"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or barcode"
              className="h-12 text-base"
              aria-busy={searching}
            />
            <p className="text-sm text-muted-foreground">{query.trim() ? "Matching items" : "Newest items. Type to find others."}</p>
          </div>
        </div>

        {selected.length > 0 && (
          <section aria-label="Picked for printing" className="rounded-xl border bg-muted/40 p-3">
            <h2 className="mb-2 text-base font-semibold">Picked ({selected.length})</h2>
            <ul className="flex flex-wrap gap-2">
              {selected.map(({ product, variant, copies: n }) => (
                <li key={variant.id} className="inline-flex items-center gap-1 rounded-full border bg-background py-1 pl-3 pr-1 text-sm">
                  <span>{product.name} {[variant.color, variant.size].filter(Boolean).join(" · ")} × {n}</span>
                  <button
                    type="button"
                    className="inline-flex size-8 items-center justify-center rounded-full hover:bg-muted"
                    aria-label={`Remove ${variant.sku}`}
                    onClick={() => setCopies((c) => ({ ...c, [variant.id]: 0 }))}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {results.length === 0 && (
          <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">No items match.</p>
        )}
        <ul className="divide-y rounded-xl border">
          {results.map((p) =>
            p.variants.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-medium">{p.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {[v.color, v.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{v.sku}</span> · {money.format(Number(v.sellingPrice))}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="size-12 text-lg"
                    aria-label={`Fewer labels for ${p.name} ${v.sku}`}
                    onClick={() => setCopy(p, v, (copies[v.id] ?? 0) - 1)}
                  >
                    −
                  </Button>
                  <Input
                    aria-label={`Number of labels for ${v.sku}`}
                    value={copies[v.id] ?? 0}
                    onChange={(e) => setCopy(p, v, Number(e.target.value.replace(/\D/g, "")) || 0)}
                    inputMode="numeric"
                    className="h-12 w-16 text-center text-base"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="size-12 text-lg"
                    aria-label={`More labels for ${p.name} ${v.sku}`}
                    onClick={() => setCopy(p, v, (copies[v.id] ?? 0) + 1)}
                  >
                    +
                  </Button>
                </div>
              </li>
            )),
          )}
        </ul>

        <div className="sticky bottom-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 p-3 shadow-md backdrop-blur md:bottom-4">
          <p className="text-base">
            {labels.length === 0
              ? "Pick an item and how many labels you need."
              : `${labels.length} label${labels.length === 1 ? "" : "s"} · ${sheets.length} ${template === "a4" ? "sheet" : "page"}${sheets.length === 1 ? "" : "s"}`}
          </p>
          <Button
            type="button"
            className="h-12 px-6 text-base"
            disabled={labels.length === 0}
            onClick={() => window.print()}
          >
            Print labels
          </Button>
        </div>
      </div>

      <div className="lbl-print-area max-h-[70vh] overflow-auto rounded-xl border bg-white p-2 print:max-h-none print:overflow-visible print:border-0 print:p-0">
        {sheets.map((sheet, i) => (
          <div key={i} className="lbl-sheet">
            {sheet.map((l) => (
              <div key={l.key} className="lbl">
                <div>
                  <div className="top">
                    <span className="shop">{shopName}</span>
                    <span className="price">{l.price}</span>
                  </div>
                  <div className="pname">{l.productName}</div>
                  <div className="vrow">
                    <span className="vname">{l.variantName || "Standard"}</span>
                    {l.mrp && <span className="mrp">MRP {l.mrp}</span>}
                  </div>
                </div>
                <div>
                  <BarcodeSvg value={l.sku} />
                  <div className="code">{l.sku}</div>
                </div>
              </div>
            ))}
          </div>
        ))}
        {labels.length === 0 && (
          <p className="p-6 text-center text-muted-foreground print:hidden">Labels will appear here.</p>
        )}
      </div>
    </div>
  );
}

function BarcodeSvg({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    JsBarcode(ref.current, value, {
      format: "CODE128",
      width: 1,
      height: 30,
      displayValue: false,
      margin: 0,
    });
  }, [value]);
  return <svg ref={ref} role="img" aria-label={`Barcode ${value}`} data-sku={value} />;
}
