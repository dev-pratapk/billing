import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { BLOCK_SIZE, topUpNumbers } from "@/lib/offline/server";

export const dynamic = "force-dynamic";

/** More reserved bill numbers for a set-up laptop (it keeps at least one block ready). */
export async function POST(request: Request) {
  if (!(await getCurrentUser())) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  const body = z.object({ deviceId: z.uuid() }).safeParse(await request.json().catch(() => ({})));
  if (!body.success) return Response.json({ ok: false, error: "Unknown laptop." }, { status: 400 });
  const r = await topUpNumbers(body.data.deviceId, BLOCK_SIZE);
  return Response.json(r, { status: r.ok ? 200 : 400 });
}
