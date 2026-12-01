/**
 * VGR agent (ADR 0018). One program, two jobs; the login key decides which:
 *  - WhatsApp sender (on the server): sends each bill PDF to the customer.
 *  - Counter printer (on the Windows laptop): prints each bill with no print window.
 * Settings (.env next to this program, or real environment variables):
 *   VGR_URL        the app's address, e.g. https://billing.example.com
 *   VGR_AGENT_KEY  the login key from Settings → Automatic print & WhatsApp
 *   PRINTER        (printer only) printer name; empty = default printer
 *   AUTH_DIR       (WhatsApp only) where the WhatsApp link is kept; default ./whatsapp-auth
 *   VGR_AGENT_FAKE_DIR  tests only: write PDFs to this folder instead of sending/printing
 */
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { config } from "dotenv";
import { Api, type AgentState, type Job } from "./api";
import { billPdf } from "./pdf";
import { FinalError, pdfName, runOnce, type Worker } from "./runner";

config({ path: resolve(process.cwd(), ".env"), quiet: true });

const URL_ = process.env.VGR_URL?.trim();
const KEY = process.env.VGR_AGENT_KEY?.trim();
const FAKE = process.env.VGR_AGENT_FAKE_DIR?.trim();
if (!URL_ || !KEY) {
  console.error("Set VGR_URL and VGR_AGENT_KEY (see agent/README.md).");
  process.exit(1);
}

const api = new Api(URL_, KEY);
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
  const store = async (job: Job, pdf: Uint8Array) => {
    // The bill link in the message needs the PDF stored in the app
    if (!job.pdfStored) await api.storePdf(job.id, pdf).catch((e) => log(`${job.doc.invoiceNo}: PDF not stored for the link: ${e.message}`));
  };

  if (FAKE) {
    await mkdir(FAKE, { recursive: true });
    setStatus({ state: "ready", detail: "Test mode (nothing is really sent)", qr: null });
    return {
      ready: () => true,
      async handle(job) {
        if (!job.phone) throw new FinalError("No phone number on the bill");
        if (job.phone.endsWith("0000")) throw new FinalError(`${job.phone} is not on WhatsApp`);
        const pdf = billPdf(job.doc, "a4");
        await store(job, pdf);
        await writeFile(join(FAKE, `${job.doc.invoiceNo}-whatsapp.pdf`), pdf);
        await appendFile(join(FAKE, "whatsapp.log"), JSON.stringify({ invoiceNo: job.doc.invoiceNo, phone: job.phone, message: job.message }) + "\n");
      },
    };
  }

  const { WhatsApp } = await import("./whatsapp");
  const wa = new WhatsApp(resolve(process.env.AUTH_DIR?.trim() || "whatsapp-auth"), (s) => setStatus(s), log);
  await wa.start();
  return {
    ready: () => wa.ready(),
    async handle(job) {
      if (!job.phone) throw new FinalError("No phone number on the bill");
      const pdf = billPdf(job.doc, "a4");
      await store(job, pdf);
      await pace();
      await wa.sendPdf(job.phone, pdf, pdfName(job.doc.invoiceNo, job.doc.customer?.name), job.message);
    },
  };
}

async function printWorker(): Promise<Worker> {
  const printer = process.env.PRINTER?.trim() || undefined;
  if (FAKE) {
    await mkdir(FAKE, { recursive: true });
    setStatus({ state: "ready", detail: "Test mode (nothing is really printed)", qr: null });
    return {
      ready: () => true,
      async handle(job) {
        await writeFile(join(FAKE, `${job.doc.invoiceNo}-print-${job.printSize ?? "thermal80"}.pdf`), billPdf(job.doc, job.printSize ?? "thermal80"));
      },
    };
  }
  const { checkPrinter, printPdf } = await import("./printer");
  let ok = false;
  const check = async () => {
    const c = await checkPrinter(printer).catch((e) => ({ ok: false as const, detail: String(e?.message ?? e) }));
    ok = c.ok;
    if (status.state !== (c.ok ? "ready" : "error") || status.detail !== c.detail) setStatus({ state: c.ok ? "ready" : "error", detail: c.detail, qr: null });
  };
  await check();
  setInterval(() => void check(), 60_000);
  return {
    ready: () => ok,
    async handle(job) {
      await printPdf(billPdf(job.doc, job.printSize ?? "thermal80"), pdfName(job.doc.invoiceNo, null), printer);
    },
  };
}

async function main() {
  const me = await api.heartbeat("error", "Starting…", null).catch((e) => {
    console.error(`The app refused this agent: ${e.message}. Check VGR_URL and VGR_AGENT_KEY.`);
    process.exit(1);
  });
  log(`Started as "${me.name}" (${me.kind === "print" ? "counter printer" : "WhatsApp sender"})`);
  const worker = me.kind === "print" ? await printWorker() : await whatsappWorker();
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
    if (n === 0) await sleep(me.kind === "print" ? 2000 : 3000);
  }
  log("Stopped");
  process.exit(0);
}

void main();
