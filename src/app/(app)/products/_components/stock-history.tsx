import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getStockHistory } from "@/lib/products/history";

const when = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Stock history for one size/colour. Picked with ?history=<variant id> on the edit page. */
export async function StockHistory({
  productId,
  variants,
  selectedId,
}: {
  productId: string;
  variants: { id: string; sku: string; size: string | null; color: string | null }[];
  selectedId: string | undefined;
}) {
  const current = variants.find((v) => v.id === selectedId) ?? variants[0];
  if (!current) return null;
  const history = await getStockHistory(current.id);
  if (!history) return null;

  return (
    <section id="history" className="space-y-4">
      <h2 className="text-lg font-semibold">Stock history</h2>

      <div className="flex flex-wrap gap-2">
        {variants.map((v) => {
          const active = v.id === current.id;
          return (
            <Link
              key={v.id}
              href={`/products/${productId}?history=${v.id}#history`}
              scroll={false}
              aria-current={active ? "true" : undefined}
              className={`rounded-lg border px-3 py-2 text-base ${active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {[v.color, v.size].filter(Boolean).join(" · ") || "Standard"}
            </Link>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-base">
        <span className="font-mono text-sm text-muted-foreground">{current.sku}</span>
        <span>Now: <strong className="tabular-nums">{history.stockQty} pcs</strong></span>
        {!history.consistent && (
          <Badge variant="destructive">History and stock do not match. Tell the owner.</Badge>
        )}
      </div>

      {history.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">No movements yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {history.rows.map((r) => (
            <li key={r.id} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 p-3 text-base">
              <div className="min-w-0">
                <p className="font-medium">{r.label}</p>
                <p className="text-sm text-muted-foreground">
                  {when.format(r.createdAt)}
                  {r.userName ? ` · ${r.userName}` : ""}
                  {r.invoiceNo ? ` · Bill ${r.invoiceNo}` : ""}
                </p>
                {r.note && <p className="truncate text-sm">{r.note}</p>}
              </div>
              <div className="text-right">
                <p className={`font-semibold tabular-nums ${r.qtyChange < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
                  {r.qtyChange > 0 ? `+${r.qtyChange}` : r.qtyChange}
                </p>
                <p className="text-sm tabular-nums text-muted-foreground">= {r.balance}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
