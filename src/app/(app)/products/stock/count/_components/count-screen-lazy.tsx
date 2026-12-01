"use client";

import dynamic from "next/dynamic";

/** The count lives in this device's storage, so the screen renders in the browser only. */
export const CountScreen = dynamic(() => import("./count-screen").then((m) => m.CountScreen), {
  ssr: false,
  loading: () => <div className="h-40 animate-pulse rounded-xl border bg-muted" aria-hidden="true" />,
});
