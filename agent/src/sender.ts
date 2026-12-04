/**
 * The WhatsApp sender loop (ADR 0018, 0019, 0024): tells the app it is alive, claims bills waiting to go
 * on WhatsApp and sends each one's message with its link. Used by the server program (main.ts) and by
 * the desktop app on the counter laptop (desktop/src/sender.ts).
 */
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Api, ApiError, type AgentState, type Job } from "./api";
import { billPdf } from "./pdf";
import { FinalError, runOnce, type Worker } from "./runner";

export type SenderOptions = {
  url: string;
  key: string;
  /** Folder that keeps the WhatsApp link, so a restart does not ask for the QR again. */
  authDir: string;
  /** Shop number with 91 (e.g. 919876543210): also offer an 8-letter code instead of the QR. */
  pairPhone?: string | null;
  /** Tests only: write the messages to this folder instead of sending. */
  fakeDir?: string | null;
  log: (msg: string) => void;
  onStatus?: (s: SenderStatus) => void;
};

export type SenderStatus = {
  state: AgentState;
  detail: string | null;
  qr: string | null;
  /** The name given in Settings, once the app has answered. */
  name: string | null;
  /** Set when the app refused the key (turned off in Settings, or not a WhatsApp sender key). The loop has ended. */
  refused: string | null;
};

export type Sender = { status(): SenderStatus; stop(): Promise<void>; done: Promise<void> };

/** "98765 43210" or "+91 98765 43210" → "919876543210"; anything else → null. */
export function pairPhoneFrom(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D/g, "");
  return d.length === 10 ? `91${d}` : d.length === 12 && d.startsWith("91") ? d : null;
}

const sleep = (ms: number, stop?: () => boolean) =>
  new Promise<void>((r) => {
    const t0 = Date.now();
    const tick = () => (stop?.() || Date.now() - t0 >= ms ? r() : setTimeout(tick, Math.min(250, ms)));
    tick();
  });

export function startSender(o: SenderOptions): Sender {
  const api = new Api(o.url, o.key);
  let status: SenderStatus = { state: "error", detail: "Starting…", qr: null, name: null, refused: null };
  let stopped = false;
  let stopWa: (() => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const publish = () => o.onStatus?.({ ...status });
  const refuse = (why: string) => {
    status = { ...status, state: "error", detail: why, qr: null, refused: why };
    stopped = true;
    publish();
  };
  const beat = async () => {
    try {
      await api.heartbeat(status.state, status.detail, status.qr);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return refuse(err.message);
      o.log(`Could not reach the app: ${err instanceof Error ? err.message : err}`);
    }
  };
  const setWa = (s: { state: AgentState; detail: string | null; qr: string | null }) => {
    status = { ...status, ...s };
    publish();
    void beat();
  };

  async function worker(): Promise<Worker> {
    let lastSent = 0;
    const pace = async () => {
      // A few seconds between messages, like a person would (lowers the risk of a WhatsApp block)
      const gap = 4000 + Math.random() * 5000;
      const wait = lastSent + gap - Date.now();
      if (wait > 0) await sleep(wait);
      lastSent = Date.now();
    };
    // The link in the message opens the bill PDF. The laptop stores it right after Save; if it
    // could not (closed too soon), make and store it here so the link still works.
    const store = async (job: Job) => {
      if (job.pdfStored) return;
      await api.storePdf(job.id, billPdf(job.doc, "a4")).catch((e) => o.log(`${job.doc.invoiceNo}: PDF not stored for the link: ${e.message}`));
    };

    if (o.fakeDir) {
      const dir = o.fakeDir;
      await mkdir(dir, { recursive: true });
      setWa({ state: "ready", detail: "Test mode (nothing is really sent)", qr: null });
      return {
        ready: () => true,
        async handle(job) {
          if (!job.phone) throw new FinalError("No phone number on the bill");
          if (job.phone.endsWith("0000")) throw new FinalError(`${job.phone} is not on WhatsApp`);
          await store(job);
          await appendFile(join(dir, "whatsapp.log"), JSON.stringify({ invoiceNo: job.doc.invoiceNo, phone: job.phone, message: job.message }) + "\n");
        },
      };
    }

    const { WhatsApp } = await import("./whatsapp");
    const wa = new WhatsApp(o.authDir, setWa, o.log, o.pairPhone ?? null);
    stopWa = () => wa.stop();
    await wa.start();
    return {
      ready: () => wa.ready(),
      async handle(job) {
        if (!job.phone) throw new FinalError("No phone number on the bill");
        await store(job);
        await pace();
        await wa.sendText(job.phone, job.message);
      },
    };
  }

  async function run() {
    // Wait for the app (the laptop may start before the internet does)
    for (;;) {
      if (stopped) return;
      try {
        const me = await api.heartbeat("error", "Starting…", null);
        if (me.kind !== "whatsapp") {
          return refuse("This key is for the old printer agent. Make a WhatsApp sender key in Settings.");
        }
        status = { ...status, name: me.name };
        o.log(`Started as "${me.name}" (WhatsApp sender)`);
        break;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return refuse(err.message);
        status = { ...status, detail: "Waiting for the internet…" };
        publish();
        o.log(`Could not reach the app: ${err instanceof Error ? err.message : err}`);
        await sleep(10_000, () => stopped);
      }
    }
    const w = await worker();
    timer = setInterval(() => void beat(), 20_000);
    while (!stopped) {
      let n = 0;
      try {
        n = await runOnce(api, w, o.log);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          refuse(err.message);
          break;
        }
        o.log(`Could not get jobs: ${err instanceof Error ? err.message : err}`);
        await sleep(10_000, () => stopped);
      }
      if (n === 0) await sleep(3000, () => stopped);
    }
  }

  const done = run()
    .catch((err) => {
      status = { ...status, state: "error", detail: err instanceof Error ? err.message : String(err) };
      publish();
      o.log(`Sender stopped: ${status.detail}`);
    })
    .finally(() => {
      if (timer) clearInterval(timer);
      stopWa?.();
    });

  return {
    status: () => ({ ...status }),
    async stop() {
      stopped = true;
      await done;
    },
    done,
  };
}
