/** One pass over the queue: claim jobs, hand each to the worker, report the result (ADR 0018). */
import type { Job } from "./api";

/** An error that trying again will not fix (e.g. the number is not on WhatsApp). */
export class FinalError extends Error {}

export type JobApi = {
  claim(limit: number): Promise<Job[]>;
  finish(id: string, result: { ok: true } | { ok: false; error: string; final: boolean }): Promise<unknown>;
};

export type Worker = {
  /** False while the worker can't work (WhatsApp not linked yet): jobs stay waiting, no attempt is used. */
  ready(): boolean;
  handle(job: Job): Promise<void>;
};

export async function runOnce(api: JobApi, worker: Worker, log: (msg: string) => void, limit = 3): Promise<number> {
  if (!worker.ready()) return 0;
  const jobs = await api.claim(limit);
  for (const job of jobs) {
    try {
      await worker.handle(job);
      await api.finish(job.id, { ok: true });
      log(`${job.doc.invoiceNo}: ${job.kind === "print" ? "printed" : "sent on WhatsApp"}`);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      const final = err instanceof FinalError;
      log(`${job.doc.invoiceNo}: ${job.kind} failed${final ? "" : " (will try again)"}: ${error}`);
      await api.finish(job.id, { ok: false, error: error.slice(0, 300), final }).catch(() => undefined);
    }
  }
  return jobs.length;
}

/** "VGR-0012 Priya.pdf" style file name, safe on Windows. */
export function pdfName(invoiceNo: string, customer: string | null | undefined): string {
  const who = (customer ?? "").replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 40);
  return `${invoiceNo}${who ? ` ${who}` : ""}.pdf`;
}
