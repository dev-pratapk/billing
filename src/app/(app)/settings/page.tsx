import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { listCategories } from "@/lib/products/queries";
import { getShopSettings } from "@/lib/shop/settings";
import { Download } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
import { SETTINGS_TABS, SettingsNav, type SettingsTab } from "./_components/settings-nav";
import { requireOwner } from "@/lib/session";
import { CategoryManager } from "./_components/category-manager";
import { ShopForm } from "./_components/shop-form";
import { ReturnForm } from "./_components/return-form";
import { LogoForm } from "./_components/logo-form";
import { OfflineSetup } from "./_components/offline-setup";
import { activeDevices } from "@/lib/offline/server";
import { AutomaticSending } from "./_components/automatic-sending";
import { DesktopBackup } from "./_components/desktop-backup";
import { sendingStatus } from "./agent-actions";

export const metadata: Metadata = { title: "Settings" };

const isTab = (v: string | undefined): v is SettingsTab => SETTINGS_TABS.some((t) => t.key === v && t.key !== "staff");

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [sp] = await Promise.all([searchParams, requireOwner()]);
  const tab: SettingsTab = isTab(sp.tab) ? sp.tab : "shop";
  return (
    <>
      <SettingsNav current={tab} />
      <PageHeader title="Settings" description={DESCRIPTIONS[tab]} />
      {tab === "shop" && <ShopTab />}
      {tab === "sending" && <AutomaticSending initial={await sendingStatus()} />}
      {tab === "offline" && <OfflineTab />}
      {tab === "returns" && <ReturnsTab />}
      {tab === "categories" && <CategoryManager categories={await listCategories()} />}
      {tab === "backup" && <BackupTab />}
    </>
  );
}

const DESCRIPTIONS: Record<SettingsTab, string> = {
  shop: "Name, address and phones on every bill, the bill wording, and the logo.",
  sending: "After Save, bills print and go to the customer on WhatsApp by themselves. Tick them on the bill screen under \"After saving\".",
  staff: "",
  offline: "Let a laptop keep billing when the internet is down.",
  returns: "How many days customers have to bring items back, and who may give money back.",
  categories: "Used to group products. A category that still has products can't be deleted.",
  backup: "Files open in Excel or Google Sheets. Bills and items use the dates you choose (IST days).",
};

async function ShopTab() {
  const shop = await getShopSettings();
  return (
    <div className="space-y-10">
      <ShopForm shop={shop} />
      <section aria-labelledby="logo-h" className="space-y-3">
        <h2 id="logo-h" className="text-lg font-semibold">Logo</h2>
        <LogoForm logoKey={shop.logoKey} />
      </section>
    </div>
  );
}

async function OfflineTab() {
  const devices = await activeDevices();
  return <OfflineSetup devices={devices.map((d) => ({ id: d.id, name: d.name, lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null }))} />;
}

async function ReturnsTab() {
  const shop = await getShopSettings();
  return <ReturnForm returnWindowDays={shop.returnWindowDays} refundPermission={shop.refundPermission} />;
}

function BackupTab() {
  return (
    <div className="space-y-6">
      <section aria-labelledby="csv-h" className="space-y-3">
        <h2 id="csv-h" className="text-lg font-semibold">Bills, items and returns</h2>
        <form id="export-form" action="/api/export/bills" method="get" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="space-y-1 text-sm"><span className="font-medium">From</span><DateField name="from" label="From" placeholder="First bill" clearable /></div>
          <div className="space-y-1 text-sm"><span className="font-medium">To</span><DateField name="to" label="To" placeholder="Today" clearable /></div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" size="xl"><Download /> Bills CSV</Button>
            <Button type="submit" variant="outline" size="xl" formAction="/api/export/items"><Download /> Items CSV</Button>
            <Button type="submit" variant="outline" size="xl" formAction="/api/export/returns"><Download /> Returns CSV</Button>
          </div>
        </form>
      </section>
      <section aria-labelledby="backup-h" className="space-y-3">
        <h2 id="backup-h" className="text-lg font-semibold">Stock and full backup</h2>
        <div className="flex flex-wrap gap-3">
          <a href="/api/export/stock" className={buttonVariants({ variant: "outline", size: "xl" })}><Download /> Stock CSV</a>
          <a href="/api/export/backup" className={buttonVariants({ size: "xl" })}><Download /> Full backup (zip)</a>
        </div>
        <p className="text-sm text-muted-foreground">The backup holds every table as CSV. Keep a copy somewhere safe, for example Google Drive.</p>
      </section>
      <DesktopBackup />
    </div>
  );
}
