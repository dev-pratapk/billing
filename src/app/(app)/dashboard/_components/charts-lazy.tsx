"use client";

import dynamic from "next/dynamic";

/** Charts draw in the browser only, so recharts stays out of the server Worker (size limit). */
const box = (h: string) => function ChartLoading() {
  return <div className={`${h} animate-pulse rounded-xl bg-muted`} aria-hidden="true" />;
};
export const SalesLine = dynamic(() => import("./charts").then((m) => m.SalesLine), { ssr: false, loading: box("h-64") });
export const HorizontalBars = dynamic(() => import("./charts").then((m) => m.HorizontalBars), { ssr: false, loading: box("h-48") });
