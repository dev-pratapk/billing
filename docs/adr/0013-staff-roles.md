# 0013 · Owner and staff logins

**Status:** Accepted (2026-12-01).

## Context
Until now there was one owner login shared by everyone at the counter (P6-04). The owner wants each
person to have their own login, to stop someone from logging in after they leave, and to keep money
decisions (refunds, cancelling bills, settings, sales figures) with the owner. The refund-permission
setting (P6-02) needed this to mean anything. Public sign-up stays off (ADR 0003).

## Decision
- **Two roles on the user row:** `role` = `owner` | `staff` (check constraint) and `active`.
  Migration 0009 made every existing login an owner. `pnpm seed:owner` always sets owner + active.
  Better Auth exposes both as read-only `additionalFields` (`input: false`), so nobody can set
  them through the auth API.
- **Owner manages logins** at Settings → Staff logins: add staff (name, email, password), set a new
  password (logs them out everywhere), turn a login off (logs them out at once) or on. The owner
  cannot turn off their own login, and there is always at least one active owner. A new login is
  created with one SQL statement (user + password row together).
- **Turned-off logins cannot sign in:** a Better Auth `session.create.before` hook refuses with
  "This login is turned off. Ask the owner." `getCurrentUser()` also treats them as logged out.
- **Everyone can change their own password** at My account (current password required, other
  devices logged out).
- **Owner only:** Settings (and every Settings action), Staff logins, Dashboard, exports and backup,
  logo changes, cancelling a bill. Staff opening those pages see "Only the owner can open this";
  routes answer 403; actions return a plain message.
- **Refunds and exchanges** follow Settings → Returns: "Only the owner" (default) or "Anyone".
- **Staff can:** bill, scan, look up and resend bills, customers (including edit), products, stock in
  and adjustments, labels.
- The nav hides what staff can't open, but **the server is the real check**: every page, action and
  route checks the role itself (`requireOwner`, `requireOwnerOrThrow`, `canRefund`, `canCancelBill`).

## Rejected
- **Better Auth's admin plugin.** Brings impersonation, bans and an API surface the shop doesn't need;
  two columns and a hook are enough and easy to read.
- **Hiding staff's prices or product editing.** Staff add stock and new stock items every day; the
  owner can review changes in stock history.
- **Per-permission checkboxes.** Two roles plus the one refund setting cover the shop's needs.

## Consequences
- Every new owner-only feature must call the owner check on the server, not only hide a link.
- e2e logs in as the owner by default; e2e/staff.spec.ts covers staff behaviour.
