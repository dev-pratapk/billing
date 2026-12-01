import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { PurchaseForm } from "../_components/purchase-form";

export const metadata: Metadata = { title: "New purchase" };

export default async function NewPurchasePage() {
  await requireOwner();
  return (
    <>
      <Link href="/products/purchases" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Purchases
      </Link>
      <PageHeader title="New purchase" description="Copy the supplier bill: each item, how many and the cost of one." />
      <PurchaseForm />
    </>
  );
}
