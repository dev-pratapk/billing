import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { getProductForEdit, listCategories } from "@/lib/products/queries";
import { ProductForm } from "../_components/product-form";

export const metadata: Metadata = { title: "Add product" };

const UUID = /^[0-9a-f-]{36}$/i;

/** Add a product; `?from=<id>` starts from a copy of another product (no stock, codes or barcodes). */
export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const [categories, copyFrom] = await Promise.all([
    listCategories(),
    from && UUID.test(from) ? getProductForEdit(from) : Promise.resolve(null),
  ]);
  return (
    <>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={copyFrom ? "Add product (copy)" : "Add product"}
          description={copyFrom ? `Started from ${copyFrom.name}. Change the name and anything else, then save.` : "Add the item, then each size or colour you sell."}
        />
        <Link href="/products/import" className="inline-flex h-12 items-center gap-2 rounded-lg border px-4 text-base hover:bg-muted">
          <FileSpreadsheet className="size-5" /> Import many from Excel
        </Link>
      </div>
      <ProductForm categories={categories} copyFrom={copyFrom ?? undefined} />
    </>
  );
}
