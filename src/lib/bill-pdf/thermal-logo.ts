/**
 * The shop logo in greys for the 80 mm thermal printer (ADR 0020). Gold on a thermal printer would
 * come out faint, so colours are turned into darker greys by how bright they are: gold prints as a
 * mid grey, magenta and outlines as dark grey; a white or transparent background stays white.
 */

/** Rewrites RGBA pixels in place to the thermal greys (pure, unit tested). */
export function toThermalGreys(px: Uint8ClampedArray): void {
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const a = px[i + 3] / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Transparent, or a white background (JPEG logos): paper colour
    const white = a < 0.1 || (r > 235 && g > 235 && b > 235);
    const v = white ? 255 : Math.round(255 - a * 255 * (1 - (0.42 * lum) / 255));
    px[i] = px[i + 1] = px[i + 2] = Math.max(0, Math.min(255, v));
    px[i + 3] = 255;
  }
}

/** Browser only: a PNG data URL of the logo in thermal greys, 360 px wide. */
export async function thermalLogo(dataUrl: string): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w = 360;
  const h = Math.max(1, Math.round((img.naturalHeight * w) / img.naturalWidth));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  toThermalGreys(data.data);
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL("image/png");
}

/** The bill's link for the QR on the A4 bill. */
export function withBillLink<T extends { shareToken: string | null }>(doc: T): T & { billLink: string | null } {
  return { ...doc, billLink: doc.shareToken ? `${window.location.origin}/b/${doc.shareToken}` : null };
}

/** Adds what the 80 mm receipt needs in the browser: the grey logo and the bill's link (for the QR). */
export async function forReceipt<T extends { logo?: string | null; shareToken: string | null }>(doc: T): Promise<T & { logoThermal: string | null; billLink: string | null }> {
  let logoThermal: string | null = null;
  if (doc.logo) logoThermal = await thermalLogo(doc.logo).catch(() => doc.logo ?? null);
  return { ...doc, logoThermal, billLink: doc.shareToken ? `${window.location.origin}/b/${doc.shareToken}` : null };
}
