import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb, schema } from "@/db";
import { LOGO_MIME, sniffImage } from "@/lib/shop/image-type";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const MAX = 400 * 1024; // the browser shrinks photos to 800 px JPEG first

async function product(id: string) {
  const [p] = await getDb().select({ key: schema.products.imageKey }).from(schema.products).where(eq(schema.products.id, id)).limit(1);
  return p ?? null;
}

/** The product photo (login required). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return new Response("Please log in.", { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return new Response("Not found.", { status: 404 });
  const p = await product(id);
  if (!p?.key) return new Response("No photo.", { status: 404 });
  const { env } = await getCloudflareContext({ async: true });
  const obj = await env.FILES.get(p.key);
  if (!obj) return new Response("No photo.", { status: 404 });
  const bytes = new Uint8Array(await obj.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return new Response("No photo.", { status: 404 });
  return new Response(bytes, { headers: { "content-type": LOGO_MIME[type], "cache-control": "private, max-age=86400" } });
}

/** Set or replace the photo: the body is a JPEG or PNG made in the browser. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ ok: false, error: "Product not found." }, { status: 404 });
  const p = await product(id);
  if (!p) return Response.json({ ok: false, error: "Product not found." }, { status: 404 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX) return Response.json({ ok: false, error: "The photo is too big. Try another one." }, { status: 413 });
  const type = sniffImage(bytes);
  if (!type) return Response.json({ ok: false, error: "Use a photo (JPG or PNG)." }, { status: 400 });
  const key = `products/${id}-${Date.now()}.${type === "png" ? "png" : "jpg"}`;
  const { env } = await getCloudflareContext({ async: true });
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: LOGO_MIME[type] } });
  await getDb().update(schema.products).set({ imageKey: key }).where(eq(schema.products.id, id));
  if (p.key) await env.FILES.delete(p.key).catch(() => {});
  revalidatePath(`/products/${id}`);
  revalidatePath("/products");
  return Response.json({ ok: true, key });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ ok: false, error: "Product not found." }, { status: 404 });
  const p = await product(id);
  await getDb().update(schema.products).set({ imageKey: null }).where(eq(schema.products.id, id));
  if (p?.key) {
    const { env } = await getCloudflareContext({ async: true });
    await env.FILES.delete(p.key).catch(() => {});
  }
  revalidatePath(`/products/${id}`);
  revalidatePath("/products");
  return Response.json({ ok: true });
}
