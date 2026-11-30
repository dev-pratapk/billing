import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Bills" };

export default function Page() {
  return (
    <>
      <PageHeader title="Bills" description="All saved bills." />
      <ComingSoon phase="Phase 4">Filter, reprint, resend on WhatsApp or cancel bills.</ComingSoon>
    </>
  );
}
