"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Something failed while loading a page. Staff can try again or go back to billing. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <div role="alert" className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-6 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-base text-muted-foreground">
        This page could not load. Check the internet connection and try again. Saved bills are safe.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Button className="h-12 text-base" onClick={() => retry()}>Try again</Button>
        <Link href="/" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base hover:bg-muted">
          Go to New Bill
        </Link>
      </div>
      {digest && <p className="text-xs text-muted-foreground">Error code: {digest}</p>}
    </div>
  );
}
