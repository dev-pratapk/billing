import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { listCategories } from "@/lib/products/queries";
import { getShopSettings } from "@/lib/shop/settings";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireOwner } from "@/lib/session";
import { CategoryManager } from "./_components/category-manager";
import { ShopForm } from "./_components/shop-form";
import { ReturnForm } from "./_components/return-form";
import { LogoForm } from "./_components/logo-form";
import { OfflineSetup } from "./_components/offline-setup";
import { activeDevices } from "@/lib/offline/server";
import { AutomaticSending } from "./_components/automatic-sending";
import { sendingStatus } from "./agent-actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireOwner();
  const [categories, shop, devices, sending] = await Promise.all([listCategories(), getShopSettings(), activeDevices(), sendingStatus()]);
  return (
    <>
      <PageHeader title="Settings" description="Shop details and the lists the shop uses." />

      <nav aria-label="Settings sections" className="mb-6 flex flex-wrap gap-2">
        {[
          ["#shop", "Shop details"],
          ["#staff", "Staff logins"],
          ["#sending", "Print & WhatsApp"],
          ["#offline", "Offline billing"],
          ["#logo", "Logo"],
          ["#returns", "Returns"],
          ["#categories", "Categories"],
          ["#export", "Export & backup"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="inline-flex h-10 items-center rounded-full border bg-card px-4 text-sm font-medium hover:bg-muted">
            {label}
          </a>
        ))}
      </nav>

      <section id="shop" className="scroll-mt-4 mb-10 space-y-3">
        <h2 className="text-lg font-semibold">Shop details</h2>
        <ShopForm shop={shop} />
      </section>

      <section id="staff" className="scroll-mt-4 mb-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div>
          <h2 className="text-lg font-semibold">Staff logins</h2>
          <p className="text-sm text-muted-foreground">Add a login for each person, reset a password, or turn a login off.</p>
        </div>
        <Link href="/settings/staff" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Manage staff logins</Link>
      </section>

      <section id="sending" className="scroll-mt-4 mb-10 space-y-3">
        <h2 className="text-lg font-semibold">Automatic print & WhatsApp</h2>
        <p className="text-sm text-muted-foreground">After Save, bills print and go to the customer on WhatsApp by themselves. Tick them on the bill screen under &quot;After saving&quot;.</p>
        <AutomaticSending initial={sending} />
      </section>

      <section id="offline" className="scroll-mt-4 mb-10 space-y-3">
        <h2 className="text-lg font-semibold">Offline billing</h2>
        <OfflineSetup devices={devices.map((d) => ({ id: d.id, name: d.name, lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null }))} />
      </section>

      <section id="logo" className="scroll-mt-4 mb-10 space-y-3">
        <h2 className="text-lg font-semibold">Logo</h2>
        <LogoForm logoKey={shop.logoKey} />
      </section>

      <section id="returns" className="scroll-mt-4 mb-10 space-y-3">
        <h2 className="text-lg font-semibold">Returns and refunds</h2>
        <ReturnForm returnWindowDays={shop.returnWindowDays} refundPermission={shop.refundPermission} />
      </section>

      <section id="categories" className="scroll-mt-4 space-y-3">
        <h2 className="text-lg font-semibold">Categories</h2>
        <p className="text-sm text-muted-foreground">
          Used to group products. A category that still has products can&apos;t be deleted.
        </p>
        <CategoryManager categories={categories} />
      </section>

      <section id="export" className="scroll-mt-4 mt-10 space-y-4">
        <h2 className="text-lg font-semibold">Export and backup</h2>
        <p className="text-sm text-muted-foreground">Files open in Excel or Google Sheets. Bills and items use the dates you choose (IST days).</p>
        <form action="/api/export/bills" method="get" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_1fr_auto]">
          <label className="space-y-1 text-sm"><span className="font-medium">From</span><input type="date" name="from" className="h-12 w-full rounded-lg border bg-background px-3 text-base" /></label>
          <label className="space-y-1 text-sm"><span className="font-medium">To</span><input type="date" name="to" className="h-12 w-full rounded-lg border bg-background px-3 text-base" /></label>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="submit" variant="outline" className="h-12 text-base">Bills CSV</Button>
            <Button type="submit" variant="outline" className="h-12 text-base" formAction="/api/export/items">Items CSV</Button>
            <Button type="submit" variant="outline" className="h-12 text-base" formAction="/api/export/returns">Returns CSV</Button>
          </div>
        </form>
        <div className="flex flex-wrap gap-3">
          <a href="/api/export/stock" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Stock CSV</a>
          <a href="/api/export/backup" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Full backup (zip)</a>
        </div>
        <p className="text-sm text-muted-foreground">The backup holds every table as CSV. Keep a copy somewhere safe, for example Google Drive.</p>
      </section>
    </>
  );
}
