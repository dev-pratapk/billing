"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { BillScreen } from "@/app/(app)/_components/bill-screen";
import { OfflineStatusBar, useOffline } from "@/components/offline-status";

export function OfflineBillPage() {
  const s = useOffline();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // The store is read once by the status bar's engine; give it a moment before saying "not set up"
    const t = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="min-h-dvh bg-background">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <p className="text-lg font-semibold text-primary">VGR Boutique · Offline billing</p>
        <Link href="/" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Back to the app</Link>
      </header>
      <main className="mx-auto max-w-6xl p-4 md:p-8">
        <OfflineStatusBar />
        {s.configured ? (
          <>
            <h1 className="mb-1 text-2xl font-semibold">New Bill (offline)</h1>
            <p className="mb-4 text-base text-muted-foreground">Bills are kept on this laptop and sent to the server when the internet is back.</p>
            <BillScreen localOnly />
          </>
        ) : ready ? (
          <div className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-6 text-center">
            <CloudOff className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
            <h1 className="text-xl font-semibold">This device is not set up for offline billing</h1>
            <p className="text-base text-muted-foreground">
              The owner can turn it on for the counter laptop in Settings → Offline billing, while the internet works.
            </p>
            <Link href="/" className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-6 text-base text-primary-foreground">Try the app again</Link>
          </div>
        ) : null}
      </main>
    </div>
  );
}
