import Link from "next/link";

/** A bill, product or customer that does not exist (or a wrong link). */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-6 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="text-base text-muted-foreground">
        This page, bill, product or customer does not exist. The link may be wrong or old.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Link href="/" className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-4 text-base text-primary-foreground">
          New Bill
        </Link>
        <Link href="/bills" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base hover:bg-muted">
          Bills
        </Link>
        <Link href="/products" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base hover:bg-muted">
          Products
        </Link>
      </div>
    </div>
  );
}
