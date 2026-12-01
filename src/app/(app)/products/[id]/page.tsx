import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getProductForEdit, listCategories } from "@/lib/products/queries";
import { ProductForm } from "../_components/product-form";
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
      <PageHeader title="Edit product" description="Change details and prices. Stock is changed on the Stock screen." />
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
