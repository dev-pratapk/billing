/**
 * VGR WhatsApp sender (ADR 0018, 0019). Runs on a server; sends each bill's message with its link
 * to the customer from the shop's WhatsApp. (Printing happens in the browser on the counter laptop.)
 * Settings (.env next to this program, or real environment variables):
 *   VGR_URL        the app's address, e.g. https://billing.example.com
 *   VGR_AGENT_KEY  the login key from Settings → Automatic print & WhatsApp
 *   AUTH_DIR       where the WhatsApp link is kept; default ./whatsapp-auth
 *   WA_PAIR_PHONE  optional: the shop's WhatsApp number, to link with an 8-letter code instead of the QR
 *   VGR_AGENT_FAKE_DIR  tests only: write the messages to this folder instead of sending
 */
import { appendFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { config } from "dotenv";
import { Api, type AgentState, type Job } from "./api";
import { billPdf } from "./pdf";
import { FinalError, runOnce, type Worker } from "./runner";

config({ path: resolve(process.cwd(), ".env"), quiet: true });

const URL_ = process.env.VGR_URL?.trim();
const KEY = process.env.VGR_AGENT_KEY?.trim();
const FAKE = process.env.VGR_AGENT_FAKE_DIR?.trim();
if (!URL_ || !KEY) {
  console.error("Set VGR_URL and VGR_AGENT_KEY (see agent/README.md).");
  process.exit(1);
}

const api = new Api(URL_, KEY);

// The Signal library prints "Bad MAC" / "Failed to decrypt" for incoming messages we never read: hide that noise
for (const k of ["error", "log", "warn"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...args: unknown[]) => {
    const first = String(args[0] ?? "");
    if (/^(Session error|Failed to decrypt|Closing (open )?session|Decrypted message with closed session)/.test(first)) return;
    orig(...args);
  };
}
const log = (m: string) => console.log(`${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}  ${m}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let status: { state: AgentState; detail: string | null; qr: string | null } = { state: "error", detail: "Starting…", qr: null };
async function beat() {
  try {
    await api.heartbeat(status.state, status.detail, status.qr);
  } catch (err) {
    log(`Could not reach the app: ${err instanceof Error ? err.message : err}`);
  }
}
function setStatus(s: typeof status) {
  status = s;
  void beat();
}

async function whatsappWorker(): Promise<Worker> {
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
    await api.storePdf(job.id, billPdf(job.doc, "a4")).catch((e) => log(`${job.doc.invoiceNo}: PDF not stored for the link: ${e.message}`));
  };

  if (FAKE) {
    await mkdir(FAKE, { recursive: true });
    setStatus({ state: "ready", detail: "Test mode (nothing is really sent)", qr: null });
    return {
      ready: () => true,
      async handle(job) {
        if (!job.phone) throw new FinalError("No phone number on the bill");
        if (job.phone.endsWith("0000")) throw new FinalError(`${job.phone} is not on WhatsApp`);
        await store(job);
        await appendFile(join(FAKE, "whatsapp.log"), JSON.stringify({ invoiceNo: job.doc.invoiceNo, phone: job.phone, message: job.message }) + "\n");
      },
    };
  }

  const { WhatsApp } = await import("./whatsapp");
  // Optional: link with a code instead of the QR (shop number, 10 digits or with 91)
  const pair = (process.env.WA_PAIR_PHONE ?? "").replace(/\D/g, "");
  const pairPhone = pair.length === 10 ? `91${pair}` : pair.length === 12 && pair.startsWith("91") ? pair : null;
  const wa = new WhatsApp(resolve(process.env.AUTH_DIR?.trim() || "whatsapp-auth"), (s) => setStatus(s), log, pairPhone);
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

async function main() {
  const me = await api.heartbeat("error", "Starting…", null).catch((e) => {
    console.error(`The app refused this agent: ${e.message}. Check VGR_URL and VGR_AGENT_KEY.`);
    process.exit(1);
  });
  if (me.kind !== "whatsapp") {
    console.error("This key is for the old printer agent. Printing now happens in the browser (ADR 0019); make a WhatsApp sender key.");
    process.exit(1);
  }
  log(`Started as "${me.name}" (WhatsApp sender)`);
  const worker = await whatsappWorker();
  setInterval(() => void beat(), 20_000);

  let stop = false;
  process.on("SIGINT", () => (stop = true));
  process.on("SIGTERM", () => (stop = true));
  while (!stop) {
    let n = 0;
    try {
      n = await runOnce(api, worker, log);
    } catch (err) {
      log(`Could not get jobs: ${err instanceof Error ? err.message : err}`);
      await sleep(10_000);
    }
    if (n === 0) await sleep(3000);
  }
  log("Stopped");
  process.exit(0);
}

void main();
