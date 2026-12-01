import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { createDevice, deviceStatus, retireDevice } from "@/lib/offline/server";

export const dynamic = "force-dynamic";

/** Is this laptop still set up? (It may have been turned off from another screen.) */
export async function GET(request: Request) {
  if (!(await getCurrentUser())) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!z.uuid().safeParse(id).success) return Response.json({ ok: false, error: "Unknown laptop." }, { status: 400 });
  const d = await deviceStatus(id);
  return Response.json({ ok: true, active: Boolean(d && !d.retiredAt), name: d?.name ?? null });
}

/** Owner: set up this laptop for offline billing. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  if (user.role !== "owner") return Response.json({ ok: false, error: "Only the owner can set up offline billing." }, { status: 403 });
  const body = z.object({ name: z.string().trim().min(2, "Give the laptop a name").max(60) }).safeParse(await request.json().catch(() => ({})));
  if (!body.success) return Response.json({ ok: false, error: body.error.issues[0]?.message ?? "Check the name." }, { status: 400 });
  return Response.json({ ok: true, ...(await createDevice(body.data.name, user)) });
}

/** Owner: turn offline billing off for a laptop (the laptop checks first that no bills are waiting). */
export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  if (user.role !== "owner") return Response.json({ ok: false, error: "Only the owner can turn offline billing off." }, { status: 403 });
  const body = z.object({ deviceId: z.uuid() }).safeParse(await request.json().catch(() => ({})));
  if (!body.success) return Response.json({ ok: false, error: "Unknown laptop." }, { status: 400 });
  const r = await retireDevice(body.data.deviceId);
  return Response.json(r, { status: r.ok ? 200 : 400 });
}
