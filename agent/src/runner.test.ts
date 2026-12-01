import { describe, expect, it } from "vitest";
import type { Job } from "./api";
import { FinalError, pdfName, runOnce, type JobApi, type Worker } from "./runner";

const job = (id: string, phone: string | null = "9876543210"): Job =>
  ({ id, kind: "whatsapp", printSize: null, attempts: 1, phone, message: "Hi", pdfStored: false, doc: { invoiceNo: `VGR-${id}`, customer: null } }) as unknown as Job;

function fakeApi(jobs: Job[]) {
  const finished: Record<string, unknown> = {};
  let claims = 0;
  const api: JobApi = {
    claim: async () => {
      claims++;
      return jobs;
    },
    finish: async (id, r) => {
      finished[id] = r;
    },
  };
  return { api, finished, claims: () => claims };
}

describe("agent runner", () => {
  it("reports each job: done, retry later, or final failure", async () => {
    const { api, finished } = fakeApi([job("1"), job("2"), job("3")]);
    const worker: Worker = {
      ready: () => true,
      handle: async (j) => {
        if (j.id === "2") throw new Error("WhatsApp is not connected");
        if (j.id === "3") throw new FinalError("9876543210 is not on WhatsApp");
      },
    };
    expect(await runOnce(api, worker, () => {})).toBe(3);
    expect(finished).toEqual({
      "1": { ok: true },
      "2": { ok: false, error: "WhatsApp is not connected", final: false },
      "3": { ok: false, error: "9876543210 is not on WhatsApp", final: true },
    });
  });

  it("takes no jobs while the worker is not ready (no attempt is used up)", async () => {
    const f = fakeApi([job("1")]);
    expect(await runOnce(f.api, { ready: () => false, handle: async () => {} }, () => {})).toBe(0);
    expect(f.claims()).toBe(0);
  });

  it("makes Windows-safe file names", () => {
    expect(pdfName("VGR-0012", "Priya / Ravi?")).toBe("VGR-0012 Priya  Ravi.pdf");
    expect(pdfName("VGR-0012", null)).toBe("VGR-0012.pdf");
  });
});
