"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/bill-pdf/client";
import { IMPORT_COLUMNS, parseCsv, tableToRows, templateCsv, type ImportRow } from "@/lib/products/import";
import { checkImport, runImport, type ImportPreview } from "../actions";

/** Three steps: get the template, choose the filled file, check and import. */
export function ImportScreen() {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [file, setFile] = useState<string | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [preview, setPreview] = useState<ImportPreview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ products: number; variants: number; skipped: string[] } | null>(null);

  const ready = preview?.filter((p) => p.problems.length === 0) ?? [];
  const bad = preview?.filter((p) => p.problems.length > 0) ?? [];

  async function read(f: File) {
    setError(null);
    setPreview(null);
    setDone(null);
    setFile(f.name);
    let table: unknown[][];
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const { default: readXlsx } = await import("read-excel-file");
        table = (await readXlsx(f)) as unknown[][];
      } else if (/\.(csv|txt)$/i.test(f.name)) {
        table = parseCsv(await f.text());
      } else {
        return setError("Choose an Excel file (.xlsx) or a CSV file. For an old .xls file, open it in Excel and save as .xlsx.");
      }
    } catch {
      return setError("This file could not be read. Open it in Excel and save it again as .xlsx or CSV.");
    }
    const t = tableToRows(table);
    if (!t.ok) return setError(t.error);
    setRows(t.rows);
    start(async () => {
      const res = await checkImport(t.rows);
      if (!res.ok) return setError(res.error);
      setPreview(res.products);
    });
  }

  function doImport() {
    if (!rows) return;
    start(async () => {
      const res = await runImport(rows);
      if (!res.ok) return setError(res.error);
      setDone(res);
      setPreview(null);
      toast.success(`${res.products} products imported`);
    });
  }

  if (done) {
    return (
      <div className="max-w-2xl space-y-4 rounded-xl border bg-card p-6">
        <p className="flex items-center gap-2 text-lg font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-6" /> {done.products} product{done.products === 1 ? "" : "s"} imported ({done.variants} sizes/colours)
        </p>
        {done.skipped.length > 0 && (
          <p className="text-base">Not imported (fix and import again): {done.skipped.join(", ")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href="/products" className="inline-flex h-12 items-center rounded-lg bg-primary px-5 text-base text-primary-foreground">See products</Link>
          <Link href="/products/labels" className="inline-flex h-12 items-center rounded-lg border px-5 text-base hover:bg-muted">Print their labels</Link>
          <Button variant="outline" className="h-12 text-base" onClick={() => { setDone(null); setRows(null); setFile(null); }}>Import another file</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <li className="space-y-3 rounded-xl border bg-card p-4">
          <p className="font-semibold">1. Get the template</p>
          <p className="text-sm text-muted-foreground">
            One row for each size or colour. Rows with the same product name become one product. Columns:{" "}
            {IMPORT_COLUMNS.join(", ")} (* = needed). New categories are added for you.
          </p>
          <Button variant="outline" className="h-12 text-base" onClick={() => downloadBlob(new Blob([templateCsv()], { type: "text/csv" }), "vgr-products-template.csv")}>
            <Download className="size-5" /> Download template
          </Button>
        </li>
        <li className="space-y-3 rounded-xl border bg-card p-4">
          <p className="font-semibold">2. Choose your filled file</p>
          <p className="text-sm text-muted-foreground">Excel (.xlsx) or CSV. Up to 2,000 rows at a time. Nothing is saved until you press Import.</p>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Products file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void read(f);
              e.target.value = "";
            }}
          />
          <Button className="h-12 text-base" disabled={pending} onClick={() => input.current?.click()}>
            <Upload className="size-5" /> {file ? "Choose another file" : "Choose file"}
          </Button>
          {file && <p className="flex items-center gap-2 text-sm"><FileSpreadsheet className="size-4" /> {file}</p>}
        </li>
      </ol>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}
      {pending && !preview && <p className="text-base text-muted-foreground" role="status">Checking the file…</p>}

      {preview && (
        <section aria-label="Check before import" className="space-y-3">
          <h2 className="text-lg font-semibold">3. Check and import</h2>
          <p className="text-base">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">{ready.length} ready</span>
            {bad.length > 0 && <> · <span className="font-semibold text-destructive">{bad.length} with problems (will be skipped)</span></>}
          </p>
          <ul className="divide-y rounded-xl border bg-card">
            {[...bad, ...ready].map((p) => (
              <li key={p.name + p.lines[0]} className="space-y-1 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 font-medium">
                    {p.problems.length ? <TriangleAlert className="size-4 shrink-0 text-destructive" /> : <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />}
                    <span className="truncate">{p.name}</span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {p.category ?? "No category"} · {p.sizes} size/colour · {p.stock} pcs · row{p.lines.length === 1 ? "" : "s"} {p.lines.join(", ")}
                  </span>
                </div>
                {p.problems.length > 0 && (
                  <ul className="ml-6 list-disc text-sm text-destructive">
                    {p.problems.map((x) => <li key={x}>{x}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <div className="sticky bottom-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 p-3 shadow-md backdrop-blur md:bottom-4">
            <p className="text-base">{ready.length} product{ready.length === 1 ? "" : "s"} will be added.</p>
            <Button className="h-12 px-6 text-base" disabled={pending || ready.length === 0} onClick={doImport}>
              {pending ? "Importing…" : `Import ${ready.length} product${ready.length === 1 ? "" : "s"}`}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
