import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return (
    <>
      <PageHeader title="Customers" description="Customer list and purchase history." />
      <ComingSoon phase="Phase 4">Search by name or phone, total spent and bill history.</ComingSoon>
    </>
  );
}
