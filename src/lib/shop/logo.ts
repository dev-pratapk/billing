import "server-only";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb, schema } from "@/db";
import { LOGO_MIME, sniffImage } from "./image-type";

/** The shop logo as a data URL for the bill PDF, or null when there is none (or it can't be read). */
export async function getLogoDataUrl(): Promise<string | null> {
  const [row] = await getDb()
    .select({ key: schema.settings.logoKey })
    .from(schema.settings)
    .where(eq(schema.settings.id, 1))
    .limit(1);
  if (!row?.key) return null;
  try {
    const { env } = await getCloudflareContext({ async: true });
    const obj = await env.FILES.get(row.key);
    if (!obj) return null;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    const type = sniffImage(bytes);
    if (!type) return null;
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${LOGO_MIME[type]};base64,${btoa(bin)}`;
  } catch (err) {
    console.error("logo read failed", err);
    return null;
  }
}
