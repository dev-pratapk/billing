import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { ImportScreen } from "./_components/import-screen";

export const metadata: Metadata = { title: "Import products" };

/** Import products from Excel or CSV (owner). */
export default async function ImportPage() {
  await requireOwner();
  return (
    <>
      <Link href="/products" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Products
      </Link>
      <PageHeader title="Import products" description="Add many products at once from an Excel or CSV file." />
      <ImportScreen />
    </>
  );
}
