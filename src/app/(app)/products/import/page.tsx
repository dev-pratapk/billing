import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { ImportScreen } from "./_components/import-screen";

export const metadata: Metadata = { title: "Import products" };

/** Import products from Excel or CSV (owner). */
export default async function ImportPage() {
  await requireOwner();
  return (
    <>
      <PageHeader back={{ href: "/products", label: "Products" }} title="Import products" description="Add many products at once from an Excel or CSV file." />
      <ImportScreen />
    </>
  );
}
