import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <>
      <PageHeader title="Settings" description="Shop details and bill settings." />
      <ComingSoon phase="Phase 1">Shop details, logo, bill prefix and footer, WhatsApp message, categories and backup.</ComingSoon>
    </>
  );
}
