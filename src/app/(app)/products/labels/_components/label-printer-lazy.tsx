"use client";

import dynamic from "next/dynamic";

/** The label screen draws barcodes and PDFs in the browser only (keeps that code out of the Worker). */
export const LabelPrinter = dynamic(() => import("./label-printer").then((m) => m.LabelPrinter), {
  ssr: false,
  loading: () => <div className="h-96 animate-pulse rounded-xl border bg-muted" aria-hidden="true" />,
});
