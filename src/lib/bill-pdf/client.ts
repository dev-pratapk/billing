/** Browser helpers shared by the success screen and the bill detail page. */
import { desktopApp, type PrintSize } from "@/lib/desktop";

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Prints a bill PDF. In the desktop app with a printer chosen for that size it prints with no print
 * window (ADR 0024); otherwise, or when that fails, the browser's print window opens. Phones should use
 * Share instead. Resolves to how it was printed.
 */
export async function printBlob(blob: Blob, size?: PrintSize): Promise<"silent" | "dialog"> {
  const desk = size ? desktopApp() : null;
  if (desk && size) {
    const r = await desk.print(new Uint8Array(await blob.arrayBuffer()), size).catch(() => null);
    if (r?.ok) return "silent";
  }
  printInFrame(blob);
  return "dialog";
}

/** The browser's print window, through a hidden frame (desktop browsers). */
function printInFrame(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  frame.src = url;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(frame);
}

/** Stores the bill PDF so the public link works. Returns null when the upload fails. */
export async function uploadBillPdf(invoiceId: string, blob: Blob): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch(`/api/bills/${invoiceId}/pdf`, {
    method: "POST",
    headers: { "content-type": "application/pdf" },
    body: blob,
  }).catch(() => null);
  if (!res) return { ok: false, error: "Could not reach the server. Check the connection and try again." };
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: body?.error ?? "Could not save the bill PDF." };
  }
  return { ok: true };
}
