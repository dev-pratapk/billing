"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Settings, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { isOwnerOnlyPath, type Role } from "@/lib/roles";
import { navItems } from "./nav-items";

/** Staff do not see owner-only pages (ADR 0013); the server refuses them anyway. */
const itemsFor = (role: Role) => navItems.filter((i) => role === "owner" || !isOwnerOnlyPath(i.href));

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function useLogout() {
  const router = useRouter();
  return async () => {
    // A tap on the wrong icon should not throw the person out (a bill not saved yet would be lost)
    if (!window.confirm("Log out of VGR Boutique? A bill you have not saved will be lost.")) return;
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  };
}

/** Desktop / tablet: fixed sidebar. */
export function Sidebar({ userName, role }: { userName: string; role: Role }) {
  const pathname = usePathname();
  const logout = useLogout();
  return (
    <aside className="hidden print:hidden md:flex md:w-60 md:flex-col md:border-r md:bg-muted/30 md:fixed md:inset-y-0">
      <div className="px-5 py-5 border-b">
        <p className="text-lg font-semibold text-primary">VGR Boutique</p>
        <p className="text-sm text-muted-foreground">Billing & Stock</p>
      </div>
      <nav aria-label="Main" className="flex-1 p-3 space-y-1">
        {itemsFor(role).map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-3 text-base font-medium transition-colors",
              isActive(pathname, href)
                ? "bg-primary text-primary-foreground"
                : "text-foreground hover:bg-muted",
            )}
          >
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="border-t p-3">
        <p className="px-3 pb-2 text-sm text-muted-foreground truncate">{userName} · {role === "owner" ? "Owner" : "Staff"}</p>
        <Link
          href="/account"
          className={cn(
            "flex w-full items-center gap-3 rounded-lg px-3 py-3 text-base font-medium",
            isActive(pathname, "/account") ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          )}
        >
          <UserRound className="size-5" />
          My account
        </Link>
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-base font-medium hover:bg-muted"
        >
          <LogOut className="size-5" />
          Log out
        </button>
      </div>
    </aside>
  );
}

/** Phone: top bar with settings + bottom tab bar. */
export function MobileTopBar({ role }: { role: Role }) {
  const logout = useLogout();
  return (
    <header className="md:hidden print:hidden sticky top-0 z-30 flex items-center justify-between border-b bg-background/95 backdrop-blur px-4 h-14 pt-[env(safe-area-inset-top)]">
      <p className="text-lg font-semibold text-primary">VGR Boutique</p>
      <div className="flex items-center gap-1">
        <Link href="/account" aria-label="My account" className="p-3 rounded-lg hover:bg-muted">
          <UserRound className="size-5" />
        </Link>
        {role === "owner" && (
          <Link href="/settings" aria-label="Settings" className="p-3 rounded-lg hover:bg-muted">
            <Settings className="size-5" />
          </Link>
        )}
        <button onClick={logout} aria-label="Log out" className="p-3 rounded-lg hover:bg-muted">
          <LogOut className="size-5" />
        </button>
      </div>
    </header>
  );
}

export function BottomNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const items = itemsFor(role).filter((i) => i.mobile);
  return (
    <nav aria-label="Main" className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)]">
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items
          .map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    "flex flex-col items-center gap-1 py-2.5 text-xs font-medium",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <Icon className={cn("size-6", active && "stroke-[2.5]")} />
                  {label}
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}
