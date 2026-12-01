import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { BillScreen } from "./_components/bill-screen";

export const metadata: Metadata = { title: "New Bill" };

export default function NewBillPage() {
  return (
    <>
      <div className="mb-4 md:mb-6">
        <PageHeader title="New Bill" description="Scan or search items, then save." />
      </div>
      <BillScreen />
    </>
  );
}
