import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { agentFromRequest, claimJobs, finishJob, jobPayload, type Agent, type AgentKind } from "@/lib/agents/server";
import { MAX_PDF_BYTES, storeBillPdf } from "@/lib/bill-pdf/store";

export const dynamic = "force-dynamic";

/**
 * The agents' API (ADR 0018), one route handler for all of it (each route handler carries its own
 * copy of the server code in the Worker, so one handler keeps the Worker small):
 *   POST /api/agent/heartbeat         state, detail, WhatsApp QR
 *   POST /api/agent/jobs/claim        next jobs with everything to render the bill PDF
 *   POST /api/agent/jobs/<id>         done or failed
 *   POST /api/agent/jobs/<id>/pdf     store the A4 PDF for the bill link
 * Agents log in with their key (Authorization: Bearer vgra_…), not a user session.
 */
export async function POST(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const agent = await agentFromRequest(request);
  if (!agent) return Response.json({ ok: false, error: "Unknown or turned-off agent token." }, { status: 401 });
  const path = (await params).path;

  if (path.length === 1 && path[0] === "heartbeat") return heartbeat(request, agent);
  if (path.length === 2 && path[0] === "jobs" && path[1] === "claim") return claim(request, agent);
  if (path[0] === "jobs" && z.uuid().safeParse(path[1]).success) {
    if (path.length === 2) return finish(request, agent, path[1]);
    if (path.length === 3 && path[2] === "pdf") return storePdf(request, agent, path[1]);
  }
  return Response.json({ ok: false, error: "Not found." }, { status: 404 });
}

const heartbeatBody = z.object({
  state: z.enum(["ready", "needs_qr", "logged_out", "error"]),
  detail: z.string().max(300).nullable().optional(),
  /** WhatsApp link code while waiting to be linked (shown as a QR in Settings). */
  qr: z.string().max(1000).nullable().optional(),
});

/** An agent says it is alive and how it is. Called every ~20 s and on every change. */
async function heartbeat(request: Request, agent: Agent) {
  const parsed = heartbeatBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "Bad heartbeat." }, { status: 400 });
  const { state, detail, qr } = parsed.data;
  await getDb()
    .update(schema.agents)
    .set({ state, stateDetail: detail ?? null, qr: state === "needs_qr" ? (qr ?? null) : null })
    .where(eq(schema.agents.id, agent.id));
  return Response.json({ ok: true, kind: agent.kind, name: agent.name });
}

const claimBody = z.object({ limit: z.number().int().min(1).max(10).default(3) });

/** Next jobs for this agent. Bills cancelled meanwhile are closed here and never sent. */
async function claim(request: Request, agent: Agent) {
  const parsed = claimBody.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  const kind = agent.kind as AgentKind;
  const origin = new URL(request.url).origin;
  const jobs = [];
  for (const job of await claimJobs(kind, parsed.data.limit)) {
    const p = await jobPayload(job, origin);
    if (!p) {
      await finishJob(job.id, kind, { ok: false, error: "Bill not found.", final: true });
      continue;
    }
    if (p.doc.status !== "paid") {
      await finishJob(job.id, kind, { ok: false, error: "Bill was cancelled.", final: true });
      continue;
    }
    jobs.push({ id: job.id, kind, printSize: job.printSize, attempts: job.attempts, ...p });
  }
  return Response.json({ ok: true, jobs });
}

const finishBody = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string().min(1).max(300), final: z.boolean().default(false) }),
]);

/** Done, or failed. `final` = trying again won't help (e.g. not on WhatsApp). */
async function finish(request: Request, agent: Agent, id: string) {
  const parsed = finishBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "Bad request." }, { status: 400 });
  const found = await finishJob(id, agent.kind as AgentKind, parsed.data);
  if (!found) return Response.json({ ok: false, error: "Job not found or not in progress." }, { status: 404 });
  return Response.json({ ok: true });
}

/** The WhatsApp agent stores the PDF it made (only for its own job in progress, only if none yet). */
async function storePdf(request: Request, agent: Agent, id: string) {
  if (Number(request.headers.get("content-length") ?? "0") > MAX_PDF_BYTES) return Response.json({ ok: false, error: "The PDF is too large." }, { status: 413 });
  const [job] = await getDb()
    .select({ invoiceId: schema.billJobs.invoiceId, pdfKey: schema.invoices.pdfKey })
    .from(schema.billJobs)
    .innerJoin(schema.invoices, eq(schema.invoices.id, schema.billJobs.invoiceId))
    .where(and(eq(schema.billJobs.id, id), eq(schema.billJobs.kind, agent.kind), eq(schema.billJobs.status, "working")))
    .limit(1);
  if (!job) return Response.json({ ok: false, error: "Job not found or not in progress." }, { status: 404 });
  if (job.pdfKey) return Response.json({ ok: true, key: job.pdfKey, already: true });
  const res = await storeBillPdf(job.invoiceId, new Uint8Array(await request.arrayBuffer()));
  if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: res.status });
  return Response.json({ ok: true, key: res.key });
}
