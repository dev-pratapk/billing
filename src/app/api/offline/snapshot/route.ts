import { getCurrentUser } from "@/lib/session";
import { buildSnapshot } from "@/lib/offline/server";

export const dynamic = "force-dynamic";

/** The laptop's copy of products, prices, stock and customers (no cost prices). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  return Response.json({ ok: true, snapshot: await buildSnapshot(user) }, { headers: { "cache-control": "no-store" } });
}
