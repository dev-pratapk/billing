"use client";

import dynamic from "next/dynamic";

/** Bill actions draw PDFs (jspdf) in the browser only, so that code stays out of the server Worker. */
export const BillActions = dynamic(() => import("./bill-actions").then((m) => m.BillActions), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl border bg-muted" aria-hidden="true" />,
});
