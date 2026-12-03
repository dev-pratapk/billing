/**
 * Who may do what (ADR 0013). Two roles: the owner, and staff at the counter.
 * Pure functions, used on the server (the real check) and in the nav (to hide what staff can't use).
 */
export type Role = "owner" | "staff";

export const isRole = (v: unknown): v is Role => v === "owner" || v === "staff";

/** Pages only the owner opens. Staff get a "only the owner" page if they try. */
export const OWNER_ONLY_PATHS = ["/dashboard", "/settings", "/bills/day-end", "/products/purchases", "/products/stock/count"] as const;

export function isOwnerOnlyPath(pathname: string): boolean {
  return OWNER_ONLY_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Returns and exchanges give money back: staff may only when the owner allows it in Settings. */
export function canRefund(role: Role, refundPermission: string): boolean {
  return role === "owner" || refundPermission === "anyone";
}

/** Cancelling a bill undoes a sale; owner only. */
export function canCancelBill(role: Role): boolean {
  return role === "owner";
}
