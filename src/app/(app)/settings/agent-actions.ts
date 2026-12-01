"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAgent, failedJobs, listAgents, pendingCounts, retryJob, revokeAgent } from "@/lib/agents/server";
import { requireOwnerOrThrow } from "@/lib/session";

/** Automatic sending (ADR 0018): owner manages the WhatsApp sender and the printer agent. */

export type AgentView = {
  id: string;
  kind: "whatsapp" | "print";
  name: string;
  online: boolean;
  lastSeenAt: string | null;
  state: string | null;
  detail: string | null;
  qr: string | null;
};

export type SendingStatus = {
  agents: AgentView[];
  pending: { whatsapp: number; print: number };
  failed: { id: string; invoiceId: string; invoiceNo: string; kind: "whatsapp" | "print"; lastError: string | null; createdAt: string }[];
};

/** Seen in the last minute = online (agents call in every ~20 s). */
const ONLINE_MS = 60_000;

export async function sendingStatus(): Promise<SendingStatus> {
  await requireOwnerOrThrow();
  const [all, pending, failed] = await Promise.all([listAgents(), pendingCounts(), failedJobs()]);
  // Only the WhatsApp sender is used now; old printer agents and print jobs are left out (ADR 0019)
  const agents = all.filter((a) => a.kind === "whatsapp");
  const now = Date.now();
  return {
    agents: agents.map((a) => ({
      id: a.id,
      kind: a.kind as AgentView["kind"],
      name: a.name,
      online: Boolean(a.lastSeenAt && now - a.lastSeenAt.getTime() < ONLINE_MS),
      lastSeenAt: a.lastSeenAt?.toISOString() ?? null,
      state: a.state,
      detail: a.stateDetail,
      qr: a.qr,
    })),
    pending,
    failed: failed.filter((f) => f.kind === "whatsapp"),
  };
}

/** A new login for an agent. The token is shown once. */
export async function createAgentLogin(input: { kind: string; name: string }): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  await requireOwnerOrThrow();
  const parsed = z
    .object({ kind: z.literal("whatsapp"), name: z.string().trim().min(1, "Give it a name.").max(60) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check." };
  const { token } = await createAgent(parsed.data.kind, parsed.data.name);
  revalidatePath("/settings");
  return { ok: true, token };
}

export async function turnOffAgent(id: string): Promise<{ ok: boolean }> {
  await requireOwnerOrThrow();
  if (!z.uuid().safeParse(id).success) return { ok: false };
  await revokeAgent(id);
  revalidatePath("/settings");
  return { ok: true };
}

export async function retryFailedJob(id: string): Promise<{ ok: boolean }> {
  await requireOwnerOrThrow();
  if (!z.uuid().safeParse(id).success) return { ok: false };
  await retryJob(id);
  revalidatePath("/settings");
  return { ok: true };
}
