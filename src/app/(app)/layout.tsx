import { requireUser } from "@/lib/session";
import { BottomNav, MobileTopBar, Sidebar } from "@/components/app-nav";
import { OfflineStatusBar } from "@/components/offline-status";
import { ConfirmProvider } from "@/components/confirm";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <ConfirmProvider>
    <div className="min-h-dvh print:min-h-0">
      <Sidebar userName={user.name} role={user.role} />
      <MobileTopBar userName={user.name} role={user.role} />
      <main className="md:pl-60 pb-24 md:pb-0 print:p-0 print:pb-0 print:pl-0">
        <div className="mx-auto max-w-6xl p-4 md:p-8 print:max-w-none print:p-0">
          <OfflineStatusBar />
          {children}
        </div>
      </main>
      <BottomNav userName={user.name} role={user.role} />
    </div>
    </ConfirmProvider>
  );
}
