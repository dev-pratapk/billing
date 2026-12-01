import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { listCategories } from "@/lib/products/queries";
import { getShopSettings } from "@/lib/shop/settings";
import { CategoryManager } from "./_components/category-manager";
import { ShopForm } from "./_components/shop-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [categories, shop] = await Promise.all([listCategories(), getShopSettings()]);
  return (
    <>
      <PageHeader title="Settings" description="Shop details and the lists the shop uses." />

      <section className="mb-10 space-y-3">
        <h2 className="text-lg font-semibold">Shop details</h2>
        <ShopForm shop={shop} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Categories</h2>
        <p className="text-sm text-muted-foreground">
          Used to group products. A category that still has products can&apos;t be deleted.
        </p>
        <CategoryManager categories={categories} />
      </section>

      <section className="mt-10 rounded-xl border border-dashed p-6 text-center text-muted-foreground">
        <p className="font-medium text-foreground">Logo and backup</p>
        <p className="mt-1">Coming later in Phase 1 (logo) and Phase 5 (backup).</p>
      </section>
    </>
  );
}
