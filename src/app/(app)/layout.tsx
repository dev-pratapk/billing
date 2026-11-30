import { requireUser } from "@/lib/session";
import { BottomNav, MobileTopBar, Sidebar } from "@/components/app-nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-dvh">
      <Sidebar userName={user.name} />
      <MobileTopBar />
      <main className="md:pl-60 pb-24 md:pb-0">
        <div className="mx-auto max-w-6xl p-4 md:p-8">{children}</div>
      </main>
      <BottomNav />
    </div>
  );
}
