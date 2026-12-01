import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { callSql, getDb, schema } from "@/db";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { fillTemplate, waNumber } from "@/lib/bill-pdf/whatsapp";
import { getBillDocument } from "@/lib/billing/document";
import { getLogoDataUrl } from "@/lib/shop/logo";

/** Automatic sending (ADR 0018): agent logins, the job queue and what an agent needs per job. */

export type AgentKind = "whatsapp" | "print";
export type PrintSize = "a4" | "thermal80";
export type Agent = typeof schema.agents.$inferSelect;

/** A job tried this many times is marked failed (the owner can retry it from Settings). */
export const MAX_ATTEMPTS = 5;
/** A job picked up but not finished in this time is given out again (the agent stopped). */
const STALE_MINUTES = 5;

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(40));
  return "vgra_" + [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

/** Makes a login for an agent. The token is shown once; only its hash is stored. */
export async function createAgent(kind: AgentKind, name: string): Promise<{ id: string; token: string }> {
  const token = randomToken();
  const [row] = await getDb()
    .insert(schema.agents)
    .values({ kind, name, tokenHash: await sha256(token) })
    .returning({ id: schema.agents.id });
  return { id: row.id, token };
}

export async function revokeAgent(id: string): Promise<void> {
  await getDb().update(schema.agents).set({ revokedAt: new Date(), qr: null }).where(eq(schema.agents.id, id));
}

/** The agent calling an /api/agent route (Authorization: Bearer vgra_…), or null. Marks it seen. */
export async function agentFromRequest(request: Request): Promise<Agent | null> {
  const m = /^Bearer (vgra_[A-Za-z0-9]{40})$/.exec(request.headers.get("authorization") ?? "");
  if (!m) return null;
  const [row] = await getDb()
    .update(schema.agents)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(schema.agents.tokenHash, await sha256(m[1])), isNull(schema.agents.revokedAt)))
    .returning();
  return row ?? null;
}

export async function listAgents(): Promise<Agent[]> {
  return getDb().select().from(schema.agents).where(isNull(schema.agents.revokedAt)).orderBy(desc(schema.agents.createdAt));
}

/** Queues the automatic print and/or WhatsApp for a bill. WhatsApp only when the bill has a mobile number. */
export async function enqueueBillJobs(
  invoiceId: string,
  want: { print?: PrintSize | null; whatsapp?: boolean },
  userId: string | null,
): Promise<{ print: boolean; whatsapp: boolean }> {
  const rows: (typeof schema.billJobs.$inferInsert)[] = [];
  if (want.print) rows.push({ invoiceId, kind: "print", printSize: want.print, createdBy: userId });
  let whatsapp = false;
  if (want.whatsapp) {
    const [c] = await callSql<{ phone: string | null }>(sql`
      select c.phone from invoices i left join customers c on c.id = i.customer_id where i.id = ${invoiceId}::uuid`);
    if (waNumber(c?.phone)) {
      rows.push({ invoiceId, kind: "whatsapp", createdBy: userId });
      whatsapp = true;
    }
  }
  if (rows.length) await getDb().insert(schema.billJobs).values(rows);
  return { print: Boolean(want.print), whatsapp };
}

export type ClaimedJob = { id: string; invoiceId: string; kind: AgentKind; printSize: PrintSize | null; attempts: number };

/** Gives the agent its next jobs (oldest first). Safe when two agents ask at once (SKIP LOCKED). */
export async function claimJobs(kind: AgentKind, limit: number): Promise<ClaimedJob[]> {
  return callSql<ClaimedJob>(sql`
    update bill_jobs set status = 'working', claimed_at = now(), attempts = attempts + 1
     where id in (
       select id from bill_jobs
        where kind = ${kind}
          and (status = 'pending' or (status = 'working' and claimed_at < now() - make_interval(mins => ${STALE_MINUTES})))
        order by created_at
        limit ${limit}
        for update skip locked)
    returning id, invoice_id as "invoiceId", kind, print_size as "printSize", attempts`);
}

/** Done, or failed (tried again later unless `final` or out of attempts). Only the agent's own kind. */
export async function finishJob(
  id: string,
  kind: AgentKind,
  result: { ok: true } | { ok: false; error: string; final: boolean },
): Promise<boolean> {
  const ok = result.ok;
  const final = !result.ok && result.final;
  const error = result.ok ? null : result.error.slice(0, 300);
  const [job] = await callSql<{ invoice_id: string; status: string }>(sql`
    update bill_jobs set
      status = case when ${ok} then 'done'
                    when ${final} or attempts >= ${MAX_ATTEMPTS} then 'failed'
                    else 'pending' end,
      done_at = case when ${ok} then now() else null end,
      last_error = ${error}
     where id = ${id}::uuid and kind = ${kind} and status = 'working'
    returning invoice_id, status`);
  if (!job) return false;
  if (result.ok && kind === "whatsapp") {
    await getDb().update(schema.invoices).set({ whatsappSentAt: new Date() }).where(eq(schema.invoices.id, job.invoice_id));
  }
  return true;
}

/** Everything an agent needs to render and send one bill. */
export async function jobPayload(
  job: ClaimedJob,
  origin: string,
): Promise<{ doc: BillDocument; phone: string | null; message: string; pdfStored: boolean } | null> {
  const [doc, logo] = await Promise.all([getBillDocument(job.invoiceId), getLogoDataUrl()]);
  if (!doc) return null;
  const billLink = doc.shareToken ? `${origin}/b/${doc.shareToken}` : "";
  let message = fillTemplate(doc.whatsappTemplate, {
    name: doc.customer?.name ?? null,
    invoiceNo: doc.invoiceNo,
    grandTotal: doc.grandTotal,
    billLink,
  });
  // The message is only text now (ADR 0019): the link is how the customer gets the bill
  if (billLink && !message.includes(billLink)) message += `\nBill: ${billLink}`;
  return { doc: { ...doc, logo }, phone: doc.customer?.phone ?? null, message, pdfStored: Boolean(doc.pdfKey) };
}

export type BillJobRow = { id: string; kind: AgentKind; printSize: PrintSize | null; status: string; attempts: number; lastError: string | null; createdAt: Date; doneAt: Date | null };

export async function jobsForBill(invoiceId: string): Promise<BillJobRow[]> {
  return getDb()
    .select({
      id: schema.billJobs.id,
      kind: sql<AgentKind>`${schema.billJobs.kind}`,
      printSize: sql<PrintSize | null>`${schema.billJobs.printSize}`,
      status: schema.billJobs.status,
      attempts: schema.billJobs.attempts,
      lastError: schema.billJobs.lastError,
      createdAt: schema.billJobs.createdAt,
      doneAt: schema.billJobs.doneAt,
    })
    .from(schema.billJobs)
    .where(eq(schema.billJobs.invoiceId, invoiceId))
    .orderBy(desc(schema.billJobs.createdAt));
}

/** Failed jobs for Settings (newest first), with the bill number. */
export async function failedJobs(limit = 20) {
  return callSql<{ id: string; invoiceId: string; invoiceNo: string; kind: AgentKind; lastError: string | null; createdAt: string }>(sql`
    select j.id, j.invoice_id as "invoiceId", i.invoice_no as "invoiceNo", j.kind, j.last_error as "lastError", j.created_at::text as "createdAt"
      from bill_jobs j join invoices i on i.id = j.invoice_id
     where j.status = 'failed'
     order by j.created_at desc limit ${limit}`);
}

export async function pendingCounts(): Promise<Record<AgentKind, number>> {
  const rows = await callSql<{ kind: AgentKind; n: number }>(sql`
    select kind, count(*)::int as n from bill_jobs where status in ('pending','working') group by kind`);
  return { whatsapp: rows.find((r) => r.kind === "whatsapp")?.n ?? 0, print: rows.find((r) => r.kind === "print")?.n ?? 0 };
}

export async function retryJob(id: string): Promise<void> {
  await getDb()
    .update(schema.billJobs)
    .set({ status: "pending", attempts: 0, lastError: null })
    .where(and(eq(schema.billJobs.id, id), eq(schema.billJobs.status, "failed")));
}

export type Queued = { whatsapp: boolean };

/**
 * Queues the automatic WhatsApp for a saved bill (ADR 0018/0019). Printing happens in the browser
 * on the counter laptop, not here. A failure never fails the sale: the bill can be sent from its page.
 */
export async function queueAfterSave(invoiceId: string, send: { whatsapp: boolean } | undefined, userId: string): Promise<Queued | null> {
  if (!send?.whatsapp) return null;
  try {
    return { whatsapp: (await enqueueBillJobs(invoiceId, { whatsapp: true }, userId)).whatsapp };
  } catch {
    return null;
  }
}
