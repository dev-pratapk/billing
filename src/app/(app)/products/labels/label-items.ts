import "server-only";
import type { ProductListRow } from "@/lib/products/queries";
import type { LabelProduct } from "./_components/label-printer";

/** Only the fields a label needs (no cost price). */
export function toLabelProduct(p: ProductListRow): LabelProduct {
  return {
    id: p.id,
    name: p.name,
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      sellingPrice: v.sellingPrice,
      mrp: v.mrp,
      barcode: v.barcode,
      stockQty: v.stockQty,
    })),
  };
}
