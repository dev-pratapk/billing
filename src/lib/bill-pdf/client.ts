/** Browser helpers shared by the success screen and the bill detail page. */

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Prints a PDF through a hidden frame (desktop browsers). Phones should use Share instead. */
export function printBlob(blob: Blob) {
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
