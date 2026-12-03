import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { StockNav } from "../_components/stock-nav";
import { requireOwner } from "@/lib/session";
import { CountScreen } from "./_components/count-screen-lazy";

export const metadata: Metadata = { title: "Stock count" };

export default async function StockCountPage() {
  await requireOwner();
  return (
    <>
      <StockNav current="count" />
      <PageHeader title="Stock count" description="Scan what is on the shelf. Your count is kept on this device until you apply it." />
      <CountScreen />
    </>
  );
}
