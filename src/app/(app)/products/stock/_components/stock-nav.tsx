import { SectionNav } from "@/components/section-nav";
import type { Role } from "@/lib/roles";

/** Stock · Purchases · Stock count. */
export function StockNav({ current, role = "owner" }: { current: "stock" | "purchases" | "count"; role?: Role }) {
  // Purchases and the stock count are the owner's (they change cost prices and correct stock)
  if (role !== "owner") return null;
  return (
    <SectionNav
      label="Stock sections"
      current={current}
      items={[
        { key: "stock", href: "/products/stock", label: "Stock" },
        { key: "purchases", href: "/products/purchases", label: "Purchases" },
        { key: "count", href: "/products/stock/count", label: "Stock count" },
      ]}
    />
  );
}
