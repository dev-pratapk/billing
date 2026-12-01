import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb, schema } from "@/db";
import { LOGO_MAX_BYTES, LOGO_MIME, sniffImage } from "@/lib/shop/image-type";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

async function currentKey() {
  const [row] = await getDb().select({ key: schema.settings.logoKey }).from(schema.settings).where(eq(schema.settings.id, 1)).limit(1);
  return row?.key ?? null;
}

/** The logo image (for the Settings preview). Login required. */
export async function GET() {
  if (!(await getCurrentUser())) return new Response("Please log in.", { status: 401 });
  const key = await currentKey();
  if (!key) return new Response("No logo.", { status: 404 });
  const { env } = await getCloudflareContext({ async: true });
  const obj = await env.FILES.get(key);
  if (!obj) return new Response("No logo.", { status: 404 });
  const bytes = new Uint8Array(await obj.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return new Response("No logo.", { status: 404 });
  return new Response(bytes, { headers: { "content-type": LOGO_MIME[type], "cache-control": "private, max-age=60" } });
}

/**
 * Upload a new logo: the body is the image itself (PNG or JPEG, up to 500 KB).
 * Stored in R2 at logo/shop-<time>.<ext>; the old file is removed after the new one is saved.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  if (user.role !== "owner") return Response.json({ ok: false, error: "Only the owner can change the logo." }, { status: 403 });
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > LOGO_MAX_BYTES) return Response.json({ ok: false, error: "The logo is too big. Use a file under 500 KB." }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0) return Response.json({ ok: false, error: "Pick an image file." }, { status: 400 });
  if (bytes.byteLength > LOGO_MAX_BYTES) return Response.json({ ok: false, error: "The logo is too big. Use a file under 500 KB." }, { status: 413 });
  const type = sniffImage(bytes);
  if (!type) return Response.json({ ok: false, error: "Use a PNG or JPG image." }, { status: 400 });

  const { env } = await getCloudflareContext({ async: true });
  const old = await currentKey();
  const key = `logo/shop-${Date.now()}.${type === "png" ? "png" : "jpg"}`;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: LOGO_MIME[type] } });
  await getDb().update(schema.settings).set({ logoKey: key }).where(eq(schema.settings.id, 1));
  if (old && old !== key) await env.FILES.delete(old).catch(() => {});
  revalidatePath("/settings");
  return Response.json({ ok: true, key });
}

/** Remove the logo. Bills made after this have no logo. */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  if (user.role !== "owner") return Response.json({ ok: false, error: "Only the owner can change the logo." }, { status: 403 });
  const old = await currentKey();
  await getDb().update(schema.settings).set({ logoKey: null }).where(eq(schema.settings.id, 1));
  if (old) {
    const { env } = await getCloudflareContext({ async: true });
    await env.FILES.delete(old).catch(() => {});
  }
  revalidatePath("/settings");
  return Response.json({ ok: true });
}
