import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Products" };

export default function Page() {
  return (
    <>
      <PageHeader title="Products" description="Products, variants, stock and labels." />
      <ComingSoon phase="Phase 1">Add sarees and other items with size/colour variants, stock in and label printing.</ComingSoon>
    </>
  );
}
