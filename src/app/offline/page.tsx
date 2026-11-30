import type { Metadata } from "next";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-4 text-center">
      <div>
        <h1 className="text-2xl font-semibold text-primary">No internet connection</h1>
        <p className="mt-2 text-muted-foreground">
          Billing needs internet to save bills and update stock.
          <br />
          Check Wi-Fi or mobile data and try again.
        </p>
        <RetryButton />
      </div>
    </main>
  );
}
