import type { Metadata } from "next";
import { OfflineBillPage } from "./offline-bill-page";

export const metadata: Metadata = { title: "Offline billing" };

/**
 * New Bill with no server at all (ADR 0007). Static: the service worker keeps this page and its files,
 * and opens it when a page can't load with no internet. Works only on a laptop set up for offline billing.
 */
export default function Page() {
  return <OfflineBillPage />;
}
