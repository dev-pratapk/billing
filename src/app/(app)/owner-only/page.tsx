import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Owner only" };

/** Where staff land if they open an owner-only page (ADR 0013). */
export default function OwnerOnlyPage() {
  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-6 text-center">
      <h1 className="text-xl font-semibold">Only the owner can open this</h1>
      <p className="text-base text-muted-foreground">Settings, the Dashboard and exports are for the owner. Ask the owner if you need something from there.</p>
      <Link href="/" className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-6 text-base text-primary-foreground">Go to New Bill</Link>
    </div>
  );
}
