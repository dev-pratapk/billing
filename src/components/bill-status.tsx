import { Badge } from "@/components/ui/badge";
import { formatPaise } from "@/lib/billing/money";

const toPaise = (v: string) => Math.round(Number(v) * 100);

/** CANCELLED / RETURNED badge for a bill (ADR 0008: a bill with returns stays paid). */
export function BillStatusBadge({ status, refunded }: { status: string; refunded: string }) {
  if (status === "cancelled") return <Badge variant="destructive">CANCELLED</Badge>;
  if (toPaise(refunded) > 0) return <Badge variant="secondary">RETURNED</Badge>;
  return null;
}

/** The bill amount in a list: struck through when cancelled, net of refunds when items came back. */
export function BillAmount({ status, grandTotal, refunded, className = "" }: { status: string; grandTotal: string; refunded: string; className?: string }) {
  const grand = toPaise(grandTotal);
  const back = toPaise(refunded);
  if (status === "cancelled") {
    return <p className={`shrink-0 text-right font-semibold tabular-nums text-muted-foreground line-through ${className}`}>{formatPaise(grand)}</p>;
  }
  return (
    <p className={`shrink-0 text-right font-semibold tabular-nums ${className}`}>
      {formatPaise(grand - back)}
      {back > 0 && <span className="block text-xs font-normal text-muted-foreground">of {formatPaise(grand)}</span>}
    </p>
  );
}
