/**
 * Silent printing on the counter laptop (ADR 0018). Windows: pdf-to-printer (SumatraPDF, no print
 * window). Linux/Mac: the system `lp` command. PRINTER = printer name; empty = the default printer.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export type PrinterCheck = { ok: true; detail: string } | { ok: false; detail: string };

export async function checkPrinter(name: string | undefined): Promise<PrinterCheck> {
  if (process.platform === "win32") {
    const ptp = await import("pdf-to-printer");
    const list = await ptp.getPrinters();
    if (name) {
      return list.some((p) => p.name === name)
        ? { ok: true, detail: `Printer: ${name}` }
        : { ok: false, detail: `Printer "${name}" not found. Printers: ${list.map((p) => p.name).join(", ") || "none"}` };
    }
    const def = await ptp.getDefaultPrinter();
    return def ? { ok: true, detail: `Printer: ${def.name} (default)` } : { ok: false, detail: "No default printer. Set PRINTER in the agent's .env." };
  }
  try {
    const { stdout } = await run("lpstat", name ? ["-p", name] : ["-d"]);
    return { ok: true, detail: stdout.trim().split("\n")[0] ?? "Printer ready" };
  } catch {
    return { ok: false, detail: name ? `Printer "${name}" not found (lpstat).` : "No default printer (lpstat -d)." };
  }
}

export async function printPdf(pdf: Uint8Array, fileName: string, printer: string | undefined): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "vgr-print-"));
  const file = join(dir, fileName);
  try {
    await writeFile(file, pdf);
    if (process.platform === "win32") {
      const ptp = await import("pdf-to-printer");
      await ptp.print(file, { printer: printer || undefined, scale: "noscale" });
    } else {
      await run("lp", [...(printer ? ["-d", printer] : []), file]);
    }
  } finally {
    // The spooler has its own copy by now; give it a moment on slow laptops
    setTimeout(() => void rm(dir, { recursive: true, force: true }), 30_000);
  }
}
