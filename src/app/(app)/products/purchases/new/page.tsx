import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { PurchaseForm } from "../_components/purchase-form";

export const metadata: Metadata = { title: "New purchase" };

export default async function NewPurchasePage() {
  await requireOwner();
  return (
    <>
      <PageHeader back={{ href: "/products/purchases", label: "Purchases" }} title="New purchase" description="Copy the supplier bill: each item, how many and the cost of one." />
      <PurchaseForm />
    </>
  );
}
