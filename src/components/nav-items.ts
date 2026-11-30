import {
  BarChart3,
  Package,
  ReceiptText,
  ScanBarcode,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; mobile: boolean };

export const navItems: NavItem[] = [
  { href: "/", label: "New Bill", icon: ScanBarcode, mobile: true },
  { href: "/products", label: "Products", icon: Package, mobile: true },
  { href: "/bills", label: "Bills", icon: ReceiptText, mobile: true },
  { href: "/customers", label: "Customers", icon: Users, mobile: true },
  { href: "/dashboard", label: "Dashboard", icon: BarChart3, mobile: true },
  { href: "/settings", label: "Settings", icon: Settings, mobile: false },
];
