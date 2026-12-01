import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { callSql, getDb, schema } from "@/db";

const { user, session, account } = schema;

export type StaffRow = { id: string; name: string; email: string; role: string; active: boolean; createdAt: Date };

export async function listUsers(): Promise<StaffRow[]> {
  return getDb()
    .select({ id: user.id, name: user.name, email: user.email, role: user.role, active: user.active, createdAt: user.createdAt })
    .from(user)
    .orderBy(asc(user.role), asc(user.name));
}

export const newStaffInput = z.object({
  name: z.string().trim().min(2, "Name is needed").max(80, "Name is too long"),
  email: z.string().trim().toLowerCase().pipe(z.email({ message: "Type a valid email, e.g. priya@vgr.in" })),
  password: z.string().min(8, "Password: at least 8 characters").max(128),
});

export const passwordInput = z.string().min(8, "Password: at least 8 characters").max(128);

/**
 * A new staff login. The user and its password row go in with one SQL statement, so a failure
 * can never leave a login without a password (Neon's HTTP driver has no transactions).
 */
export async function createStaff(input: z.infer<typeof newStaffInput>): Promise<{ ok: true } | { ok: false; error: string }> {
  const [taken] = await getDb().select({ id: user.id }).from(user).where(eq(user.email, input.email)).limit(1);
  if (taken) return { ok: false, error: "That email already has a login." };
  const id = crypto.randomUUID();
  const hash = await hashPassword(input.password);
  await callSql(sql`
    with u as (
      insert into "user" (id, name, email, email_verified, role, active)
      values (${id}, ${input.name}, ${input.email}, true, 'staff', true)
      returning id
    )
    insert into account (id, account_id, provider_id, user_id, password)
    select ${crypto.randomUUID()}, u.id, 'credential', u.id, ${hash} from u`);
  return { ok: true };
}

/** Owner sets a new password for someone; they are logged out everywhere. */
export async function resetPassword(userId: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const hash = await hashPassword(password);
  const rows = await getDb()
    .update(account)
    .set({ password: hash, updatedAt: new Date() })
    .where(sql`${account.userId} = ${userId} and ${account.providerId} = 'credential'`)
    .returning({ id: account.id });
  if (rows.length === 0) return { ok: false, error: "That login was not found." };
  await getDb().delete(session).where(eq(session.userId, userId));
  return { ok: true };
}

/**
 * Turn a login off (they are logged out at once and cannot log in) or back on.
 * The owner cannot turn off their own login, and there is always at least one active owner.
 */
export async function setActive(actorId: string, userId: string, active: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!active && actorId === userId) return { ok: false, error: "You can't turn off your own login." };
  const [target] = await getDb().select({ role: user.role }).from(user).where(eq(user.id, userId)).limit(1);
  if (!target) return { ok: false, error: "That login was not found." };
  if (!active && target.role === "owner") {
    const [{ n }] = await getDb()
      .select({ n: sql<number>`count(*)::int` })
      .from(user)
      .where(sql`${user.role} = 'owner' and ${user.active} and ${user.id} <> ${userId}`);
    if (Number(n) === 0) return { ok: false, error: "There must always be one owner who can log in." };
  }
  await getDb().update(user).set({ active, updatedAt: new Date() }).where(eq(user.id, userId));
  if (!active) await getDb().delete(session).where(eq(session.userId, userId));
  return { ok: true };
}
