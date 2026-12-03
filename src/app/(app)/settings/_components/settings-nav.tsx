import { SectionNav } from "@/components/section-nav";

export const SETTINGS_TABS = [
  { key: "shop", href: "/settings", label: "Shop & logo" },
  { key: "sending", href: "/settings?tab=sending", label: "Print & WhatsApp" },
  { key: "staff", href: "/settings/staff", label: "Staff logins" },
  { key: "offline", href: "/settings?tab=offline", label: "Offline billing" },
  { key: "returns", href: "/settings?tab=returns", label: "Returns" },
  { key: "categories", href: "/settings?tab=categories", label: "Categories" },
  { key: "backup", href: "/settings?tab=backup", label: "Export & backup" },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["key"];

/** One tab per part of Settings, instead of one long page. */
export function SettingsNav({ current }: { current: SettingsTab }) {
  return <SectionNav label="Settings sections" items={[...SETTINGS_TABS]} current={current} />;
}
