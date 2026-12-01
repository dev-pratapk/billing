import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Copy, Tag } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { getProductForEdit, listCategories } from "@/lib/products/queries";
import { ProductForm } from "../_components/product-form";
import { ProductPhoto } from "../_components/product-photo";
import { StockHistory } from "../_components/stock-history";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ history?: string }>;
}) {
  const { id } = await params;
  const { history } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [product, categories] = await Promise.all([getProductForEdit(id), listCategories()]);
  if (!product) notFound();

  return (
    <>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Edit product" description="Change details and prices. Stock is changed on the Stock screen." />
        <div className="flex flex-wrap gap-2">
          <Link href={`/products/labels?product=${product.id}`} className="inline-flex h-12 items-center gap-2 rounded-lg border px-4 text-base hover:bg-muted">
            <Tag className="size-5" /> Print labels
          </Link>
          <Link href="/products/stock" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">
            Stock in / adjust
          </Link>
          <Link href={`/products/new?from=${product.id}`} className="inline-flex h-12 items-center gap-2 rounded-lg border px-4 text-base hover:bg-muted">
            <Copy className="size-5" /> Copy
          </Link>
        </div>
      </div>
      <div className="mb-6">
        <ProductPhoto productId={product.id} imageKey={product.imageKey} />
      </div>
      <ProductForm categories={categories} initial={product} />
      <div className="mt-10">
        <StockHistory
          productId={product.id}
          variants={product.variants}
          selectedId={history}
        />
      </div>
    </>
  );
}
