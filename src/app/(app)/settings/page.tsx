import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { listCategories } from "@/lib/products/queries";
import { CategoryManager } from "./_components/category-manager";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const categories = await listCategories();
  return (
    <>
      <PageHeader title="Settings" description="Shop details and the lists the shop uses." />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Categories</h2>
        <p className="text-sm text-muted-foreground">
          Used to group products. A category that still has products can&apos;t be deleted.
        </p>
        <CategoryManager categories={categories} />
      </section>

      <section className="mt-8 rounded-xl border border-dashed p-6 text-center text-muted-foreground">
        <p className="font-medium text-foreground">Shop details, logo and backup</p>
        <p className="mt-1">Coming in Phase 1 (P1-09).</p>
      </section>
    </>
  );
}
