import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { listCategories } from "@/lib/products/queries";
import { ProductForm } from "../_components/product-form";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  const categories = await listCategories();
  return (
    <>
      <PageHeader title="Add product" description="Add the item, then each size or colour you sell." />
      <ProductForm categories={categories} />
    </>
  );
}
