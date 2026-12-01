import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { listProducts } from "@/lib/products/queries";
import { getShopSettings } from "@/lib/shop/settings";
import { LabelPrinter } from "./_components/label-printer";

export const metadata: Metadata = { title: "Print labels" };

export default async function LabelsPage() {
  const [products, shop] = await Promise.all([listProducts({}), getShopSettings()]);
  return (
    <>
      <Link href="/products" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-5" /> Products
      </Link>
      <div className="print:hidden">
        <PageHeader title="Print labels" description="Pick each size or colour and how many labels you need." />
      </div>
      <LabelPrinter
        products={products.map((p) => ({
          id: p.id,
          name: p.name,
          variants: p.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            size: v.size,
            color: v.color,
            sellingPrice: v.sellingPrice,
          })),
        }))}
        shopName={shop.shopName ?? "VGR Boutique"}
      />
    </>
  );
}
