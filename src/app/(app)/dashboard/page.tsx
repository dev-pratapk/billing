import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Dashboard" };

export default function Page() {
  return (
    <>
      <PageHeader title="Dashboard" description="Sales and stock at a glance." />
      <ComingSoon phase="Phase 5">Sales cards, charts, top products, low stock and CSV export.</ComingSoon>
    </>
  );
}
