import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { CountScreen } from "./_components/count-screen-lazy";

export const metadata: Metadata = { title: "Stock count" };

export default async function StockCountPage() {
  await requireOwner();
  return (
    <>
      <Link href="/products/stock" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Stock
      </Link>
      <PageHeader title="Stock count" description="Scan what is on the shelf. Your count is kept on this device until you apply it." />
      <CountScreen />
    </>
  );
}
