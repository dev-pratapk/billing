/** Talks to the VGR app's /api/agent routes with the agent's login key (ADR 0018). */
import type { BillDocument } from "@/lib/bill-pdf/types";

export type Job = {
  id: string;
  kind: "whatsapp" | "print";
  printSize: "a4" | "thermal80" | null;
  attempts: number;
  doc: BillDocument;
  phone: string | null;
  message: string;
  pdfStored: boolean;
};

export type AgentState = "ready" | "needs_qr" | "logged_out" | "error";

/** The app answered with an error. status 401 = the key is unknown or was turned off in Settings. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export class Api {
  constructor(
    private readonly base: string,
    private readonly key: string,
  ) {}

  private async call<T>(path: string, body: unknown, contentType = "application/json"): Promise<T> {
    const res = await fetch(new URL(path, this.base), {
      method: "POST",
      headers: { authorization: `Bearer ${this.key}`, "content-type": contentType },
      body: contentType === "application/json" ? JSON.stringify(body) : (body as BodyInit),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !json?.ok) throw new ApiError(json?.error ?? `Server answered ${res.status}`, res.status);
    return json as T;
  }

  heartbeat(state: AgentState, detail: string | null, qr: string | null) {
    return this.call<{ ok: true; kind: "whatsapp" | "print"; name: string }>("/api/agent/heartbeat", { state, detail, qr });
  }

  async claim(limit: number): Promise<Job[]> {
    return (await this.call<{ ok: true; jobs: Job[] }>("/api/agent/jobs/claim", { limit })).jobs;
  }

  finish(id: string, result: { ok: true } | { ok: false; error: string; final: boolean }) {
    return this.call(`/api/agent/jobs/${id}`, result);
  }

  storePdf(id: string, pdf: Uint8Array) {
    return this.call(`/api/agent/jobs/${id}/pdf`, pdf, "application/pdf");
  }
}
