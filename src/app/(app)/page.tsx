import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { callSql } from "@/db";
import { getShopSettings } from "@/lib/shop/settings";
import { requireUser } from "@/lib/session";
import { BillScreen } from "./_components/bill-screen";
import { GettingStarted } from "./_components/getting-started";

export const metadata: Metadata = { title: "New Bill" };

export default async function NewBillPage() {
  const me = await requireUser();
  let steps = null;
  if (me.role === "owner") {
    const [[c], shop] = await Promise.all([
      callSql<{ products: number; bills: number; staff: number }>(sql`
        select (select count(*) from products where is_active)::int as products,
               (select count(*) from invoices)::int as bills,
               (select count(*) from "user" where role = 'staff')::int as staff`),
      getShopSettings(),
    ]);
    if (c.bills === 0) {
      steps = [
        { done: Boolean(shop.shopName && shop.phone1 && shop.address), title: "Shop details", text: "Name, address and phone print on every bill.", href: "/settings", action: "Open Settings" },
        { done: c.products > 0, title: "Add your products", text: "Each size or colour gets its own barcode.", href: "/products/new", action: "Add product" },
        { done: false, title: "Print barcode labels", text: "Stick them on the items, then scan at billing.", href: "/products/labels", action: "Print labels" },
        { done: c.staff > 0, title: "Logins for staff (optional)", text: "Each person bills with their own login.", href: "/settings/staff", action: "Add staff" },
      ];
    }
  }
  return (
    <>
      {steps && <GettingStarted steps={steps} />}
      <div className="mb-4 md:mb-6">
        <PageHeader title="New Bill" description="Scan or search items, then save." />
      </div>
      <BillScreen />
    </>
  );
}
