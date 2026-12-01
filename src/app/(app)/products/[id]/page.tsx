import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getProductForEdit, listCategories } from "@/lib/products/queries";
import { ProductForm } from "../_components/product-form";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [product, categories] = await Promise.all([getProductForEdit(id), listCategories()]);
  if (!product) notFound();

  return (
    <>
      <PageHeader title="Edit product" description="Change details and prices. Stock is changed on the Stock screen." />
      <ProductForm categories={categories} initial={product} />
    </>
  );
}
