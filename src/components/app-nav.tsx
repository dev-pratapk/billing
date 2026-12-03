"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronsUpDown, LogOut, Menu, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import type { Role } from "@/lib/roles";
import { useConfirm } from "@/components/confirm";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { activeHref, bottomFor, groupsFor, moreFor } from "./nav-items";

type User = { userName: string; role: Role };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

function useLogout() {
  const router = useRouter();
  const confirm = useConfirm();
  return async () => {
    // A tap on the wrong item should not throw the person out (a bill not saved yet would be lost)
    const ok = await confirm({
      title: "Log out?",
      description: "A bill you have not saved will be lost.",
      confirmLabel: "Log out",
      cancelLabel: "Stay",
    });
    if (!ok) return;
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  };
}

/** Name, role, My account and Log out. */
function UserMenu({ userName, role, compact }: User & { compact?: boolean }) {
  const router = useRouter();
  const logout = useLogout();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className={cn(
          "flex items-center gap-3 rounded-lg text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          compact ? "p-1.5" : "w-full p-2",
        )}
      >
        <Avatar className={compact ? "size-9" : "size-10"}>
          <AvatarFallback className="bg-primary/10 font-semibold text-primary">{initials(userName)}</AvatarFallback>
        </Avatar>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{userName}</span>
              <span className="block text-xs text-muted-foreground">{role === "owner" ? "Owner" : "Staff"}</span>
            </span>
            <ChevronsUpDown className="size-4 text-muted-foreground" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} side={compact ? "bottom" : "top"} className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {userName} · {role === "owner" ? "Owner" : "Staff"}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="h-11 text-base" onClick={() => router.push("/account")}>
          <UserRound />
          My account
        </DropdownMenuItem>
        <DropdownMenuItem className="h-11 text-base" variant="destructive" onClick={logout}>
          <LogOut />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Desktop / tablet: fixed sidebar, grouped. */
export function Sidebar({ userName, role }: User) {
  const pathname = usePathname();
  const groups = groupsFor(role);
  const active = activeHref(pathname, groups.flatMap((g) => g.items.map((i) => i.href)));
  return (
    <aside className="hidden print:hidden md:fixed md:inset-y-0 md:flex md:w-60 md:flex-col md:border-r md:bg-muted/30">
      <Link href="/" className="flex items-center gap-3 border-b px-5 py-4">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">VGR</span>
        <span>
          <span className="block font-semibold leading-tight">VGR Boutique</span>
          <span className="block text-xs text-muted-foreground">Billing & Stock</span>
        </span>
      </Link>
      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto p-3">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{g.label}</p>
            <ul className="space-y-0.5">
              {g.items.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active === href ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium transition-colors",
                      active === href ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted",
                    )}
                  >
                    <Icon className="size-5" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t p-2">
        <UserMenu userName={userName} role={role} />
      </div>
    </aside>
  );
}

/** Phone: name of the shop and the account menu. Everything else is in the bottom bar. */
export function MobileTopBar({ userName, role }: User) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden md:hidden">
      <Link href="/" className="text-lg font-semibold text-primary">VGR Boutique</Link>
      <UserMenu userName={userName} role={role} compact />
    </header>
  );
}

const tab = (active: boolean) =>
  cn("flex h-full w-full flex-col items-center justify-center gap-1 text-xs font-medium", active ? "text-primary" : "text-muted-foreground");

export function BottomNav({ userName, role }: User) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = bottomFor(role);
  const more = moreFor(role);
  const active = activeHref(pathname, [...items, ...more].map((i) => i.href));
  const inMore = more.some((i) => i.href === active);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)] print:hidden md:hidden">
      <ul className="grid h-16 grid-cols-5">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} aria-current={active === href ? "page" : undefined} className={tab(active === href)}>
              <Icon className={cn("size-6", active === href && "stroke-[2.5]")} />
              {label}
            </Link>
          </li>
        ))}
        <li>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger className={tab(inMore)} aria-label="More">
              <Menu className={cn("size-6", inMore && "stroke-[2.5]")} />
              More
            </SheetTrigger>
            <SheetContent side="bottom" className="rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <SheetHeader>
                <SheetTitle className="text-lg">More</SheetTitle>
                <SheetDescription>
                  {userName} · {role === "owner" ? "Owner" : "Staff"}
                </SheetDescription>
              </SheetHeader>
              <ul aria-label="More places" className="grid grid-cols-3 gap-2 px-4">
                {more.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={() => setOpen(false)}
                      aria-current={active === href ? "page" : undefined}
                      className={cn(
                        "flex h-20 flex-col items-center justify-center gap-1.5 rounded-xl border text-sm font-medium",
                        active === href ? "border-primary bg-primary/5 text-primary" : "hover:bg-muted",
                      )}
                    >
                      <Icon className="size-6" />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  );
}
