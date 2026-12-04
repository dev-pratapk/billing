/**
 * Printing a bill PDF with no print window (ADR 0024, D2). Windows: SumatraPDF through pdf-to-printer,
 * to the printer chosen for that size. Other systems: the `lp` command (for trying it on Linux/Mac).
 * VGR_PRINT_FAKE_DIR (tests only): write the PDF there instead of printing.
 */
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { promisify } from "node:util";

const run = promisify(execFile);
export type PrintSize = "thermal80" | "a4";
export const PRINT_SIZES: readonly PrintSize[] = ["thermal80", "a4"];

let fakeCount = 0;

/** SumatraPDF must be outside app.asar to run; electron-builder unpacks it (asarUnpack). */
function sumatraPath(): string {
  const dir = dirname(createRequire(import.meta.url).resolve("pdf-to-printer"));
  return join(dir, "SumatraPDF-3.4.6-32.exe").replace(`app.asar${process.platform === "win32" ? "\\" : "/"}`, `app.asar.unpacked${process.platform === "win32" ? "\\" : "/"}`);
}

export async function printPdf(pdf: Uint8Array, printer: string, size: PrintSize): Promise<void> {
  const fake = process.env.VGR_PRINT_FAKE_DIR?.trim();
  if (fake) {
    await mkdir(fake, { recursive: true });
    await writeFile(join(fake, `${++fakeCount}-${size}-${printer.replace(/[^\w.-]+/g, "_")}.pdf`), pdf);
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), "vgr-print-"));
  const file = join(dir, `bill-${size}.pdf`);
  try {
    await writeFile(file, pdf);
    if (process.platform === "win32") {
      const ptp = await import("pdf-to-printer");
      // noscale: the PDF is already the paper's size (80 mm roll or A4)
      await ptp.print(file, { printer, scale: "noscale", sumatraPdfPath: sumatraPath() });
    } else {
      await run("lp", ["-d", printer, file]);
    }
  } finally {
    // The print queue has its own copy by now; give a slow laptop a moment
    setTimeout(() => void rm(dir, { recursive: true, force: true }), 30_000);
  }
}
