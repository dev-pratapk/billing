"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage } from "@/db";
import { OwnerOnlyError, requireOwnerOrThrow } from "@/lib/session";
import { createStaff, newStaffInput, passwordInput, resetPassword, setActive } from "@/lib/staff/manage";

type Result = { ok: true } | { ok: false; error: string };

async function owner() {
  try {
    return await requireOwnerOrThrow();
  } catch (err) {
    if (err instanceof OwnerOnlyError) return null;
    throw err;
  }
}

const ONLY_OWNER: Result = { ok: false, error: "Only the owner can manage logins." };

export async function addStaff(input: unknown): Promise<Result> {
  if (!(await owner())) return ONLY_OWNER;
  const parsed = newStaffInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  try {
    const r = await createStaff(parsed.data);
    if (r.ok) revalidatePath("/settings/staff");
    return r;
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

export async function setStaffPassword(userId: string, password: string): Promise<Result> {
  if (!(await owner())) return ONLY_OWNER;
  if (!z.string().min(1).safeParse(userId).success) return { ok: false, error: "That login was not found." };
  const pw = passwordInput.safeParse(password);
  if (!pw.success) return { ok: false, error: pw.error.issues[0]?.message ?? "Check the password." };
  const r = await resetPassword(userId, pw.data);
  if (r.ok) revalidatePath("/settings/staff");
  return r;
}

export async function setStaffActive(userId: string, active: boolean): Promise<Result> {
  const me = await owner();
  if (!me) return ONLY_OWNER;
  if (!z.string().min(1).safeParse(userId).success) return { ok: false, error: "That login was not found." };
  const r = await setActive(me.id, userId, Boolean(active));
  if (r.ok) revalidatePath("/settings/staff");
  return r;
}
