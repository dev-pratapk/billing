import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { listProducts } from "@/lib/products/queries";
import { getShopSettings } from "@/lib/shop/settings";
import { LabelPrinter } from "./_components/label-printer-lazy";
import { productIdForVariant } from "@/lib/products/queries";
import { toLabelProduct } from "./label-items";
import { purchaseLabelCounts } from "@/lib/stock/queries";

export const metadata: Metadata = { title: "Print labels" };

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Starts with the 30 newest products (search finds the rest). From a product page,
 * /products/labels?product=<id> starts with that product and one label per piece in stock;
 * ?variant=&qty= (after stock in) and ?purchase= (after a purchase) pick those pieces.
 */
export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string; variant?: string; qty?: string; purchase?: string }>;
}) {
  const { product, variant, qty, purchase } = await searchParams;
  // ?purchase=<id>: every item on that supplier bill, one label per piece bought
  const bought = purchase && UUID.test(purchase) ? await purchaseLabelCounts(purchase) : null;
  // ?variant=<id>&qty=<n>: after stock in, that size/colour with that many labels
  const oneVariant = variant && UUID.test(variant) ? variant : null;
  const one = oneVariant ? await productIdForVariant(oneVariant) : product && UUID.test(product) ? product : null;
  const count = Math.min(500, Math.max(1, Number.parseInt(qty ?? "", 10) || 1));
  const [rows, shop] = await Promise.all([
    bought ? listProducts({ ids: bought.productIds }) : one ? listProducts({ ids: [one] }) : listProducts({ order: "newest", limit: 30 }),
    getShopSettings(),
  ]);
  const initial = rows.map(toLabelProduct);
  const preselect = bought
    ? Object.fromEntries(Object.entries(bought.counts).map(([v, n]) => [v, Math.min(500, n)]))
    : oneVariant
    ? { [oneVariant]: count }
    : one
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
