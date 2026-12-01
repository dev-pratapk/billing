import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { listProducts } from "@/lib/products/queries";
import { getShopSettings } from "@/lib/shop/settings";
import { LabelPrinter } from "./_components/label-printer";
import { toLabelProduct } from "./label-items";

export const metadata: Metadata = { title: "Print labels" };

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Starts with the 30 newest products (search finds the rest). From a product page,
 * /products/labels?product=<id> starts with that product and one label per piece in stock.
 */
export default async function LabelsPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const { product } = await searchParams;
  const one = product && UUID.test(product) ? product : null;
  const [rows, shop] = await Promise.all([
    one ? listProducts({ ids: [one] }) : listProducts({ order: "newest", limit: 30 }),
    getShopSettings(),
  ]);
  const initial = rows.map(toLabelProduct);
  const preselect = one
    ? Object.fromEntries(initial.flatMap((p) => p.variants.map((v) => [v.id, Math.max(1, v.stockQty)])))
    : {};
  return (
    <>
      <Link href="/products" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-5" /> Products
      </Link>
      <div className="print:hidden">
        <PageHeader title="Print labels" description="Find each size or colour and pick how many labels you need." />
      </div>
      <LabelPrinter initial={initial} preselect={preselect} shopName={shop.shopName ?? "VGR Boutique"} />
    </>
  );
}
