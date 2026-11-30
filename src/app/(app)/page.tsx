import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "New Bill" };

export default function Page() {
  return (
    <>
      <PageHeader title="New Bill" description="Scan or search items to start a bill." />
      <ComingSoon phase="Phase 2">Scan box, camera scan, cart, customer lookup and Save Bill.</ComingSoon>
    </>
  );
}
