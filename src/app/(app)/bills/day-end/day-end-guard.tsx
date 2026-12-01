"use client";

import { useOffline } from "@/components/offline-status";

/** Hides day-end totals while this laptop still has offline bills waiting (ADR 0007). */
export function DayEndGuard({ children }: { children: React.ReactNode }) {
  const s = useOffline();
  if (s.configured && s.waiting > 0) {
    return (
      <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-base">
        <p className="font-semibold">Not final yet: {s.waiting} bill{s.waiting === 1 ? " is" : "s are"} still waiting on this laptop.</p>
        <p className="mt-1">Connect to the internet and wait until the bar says Online, then open Day end again.</p>
      </div>
    );
  }
  return <>{children}</>;
}
