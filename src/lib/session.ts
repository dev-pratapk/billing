import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { isRole, type Role } from "./roles";

export type CurrentUser = { id: string; name: string; email: string; role: Role };

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user as typeof session.user & { role?: unknown; active?: unknown };
  // A login turned off after it signed in is treated as logged out (its sessions are also deleted).
  if (u.active === false) return null;
  return { id: u.id, name: u.name, email: u.email, role: isRole(u.role) ? u.role : "staff" };
}

/**
 * Call at the top of every page, Server Action and Route Handler that touches data
 * (the only public route is the bill share link /b/[token]).
 * Pages: redirects to /login. Use requireUserOrThrow() in Route Handlers / Server Actions
 * that should answer 401 instead of redirecting.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
  }
}

export async function requireUserOrThrow(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/** Owner-only pages (ADR 0013): staff are sent to a short "only the owner" page. */
export async function requireOwner(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "owner") redirect("/owner-only");
  return user;
}

export class OwnerOnlyError extends Error {
  constructor() {
    super("Only the owner can do this.");
  }
}

/** Owner-only Server Actions and Route Handlers. Throws UnauthorizedError or OwnerOnlyError. */
export async function requireOwnerOrThrow(): Promise<CurrentUser> {
  const user = await requireUserOrThrow();
  if (user.role !== "owner") throw new OwnerOnlyError();
  return user;
}
