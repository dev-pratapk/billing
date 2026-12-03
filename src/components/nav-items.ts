import {
  BarChart3,
  Boxes,
  CalendarCheck,
  ClipboardList,
  Package,
  ReceiptText,
  ScanBarcode,
  Settings,
  Truck,
  Undo2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { isOwnerOnlyPath, type Role } from "@/lib/roles";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { label: string; items: NavItem[] };

/** Sidebar groups: selling at the counter, the stock, and the owner's screens. */
export const navGroups: NavGroup[] = [
  {
    label: "Sell",
    items: [
      { href: "/", label: "New Bill", icon: ScanBarcode },
      { href: "/bills", label: "Bills", icon: ReceiptText },
      { href: "/customers", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Stock",
    items: [
      { href: "/products", label: "Products", icon: Package },
      { href: "/products/stock", label: "Stock", icon: Boxes },
    ],
  },
  {
    label: "Shop",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** Shortcuts in the phone's "More" sheet (things not on the bottom bar). */
export const moreLinks: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/products/stock", label: "Stock", icon: Boxes },
  { href: "/products/purchases", label: "Purchases", icon: Truck },
  { href: "/products/stock/count", label: "Stock count", icon: ClipboardList },
  { href: "/bills/day-end", label: "Day end", icon: CalendarCheck },
  { href: "/bills/returns", label: "Returns", icon: Undo2 },
  { href: "/settings", label: "Settings", icon: Settings },
];

const allowed = (role: Role) => (i: NavItem) => role === "owner" || !isOwnerOnlyPath(i.href);

export function groupsFor(role: Role): NavGroup[] {
  return navGroups.map((g) => ({ ...g, items: g.items.filter(allowed(role)) })).filter((g) => g.items.length > 0);
}

/** Phone bottom bar: 4 places + More. The owner gets the Dashboard; staff get Customers. */
export function bottomFor(role: Role): NavItem[] {
  const all = navGroups.flatMap((g) => g.items);
  const pick = (href: string) => all.find((i) => i.href === href)!;
  return ["/", "/bills", "/products", role === "owner" ? "/dashboard" : "/customers"].map(pick);
}

export function moreFor(role: Role): NavItem[] {
  const onBar = new Set(bottomFor(role).map((i) => i.href));
  return moreLinks.filter(allowed(role)).filter((i) => !onBar.has(i.href));
}

/** The nav entry for a path: the longest matching href ("/products/stock" beats "/products"). */
export function activeHref(pathname: string, hrefs: string[]): string | null {
  let best: string | null = null;
  for (const h of hrefs) {
    const hit = h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`);
    if (hit && (!best || h.length > best.length)) best = h;
  }
  // Purchases and stock count live under Products in the address but belong to Stock
  if (best === "/products" && /^\/products\/(purchases|stock)/.test(pathname)) return hrefs.includes("/products/stock") ? "/products/stock" : best;
  return best;
}
