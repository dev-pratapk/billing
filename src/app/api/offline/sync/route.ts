import { getCurrentUser } from "@/lib/session";
import { syncBill } from "@/lib/offline/server";
import { offlineBill, type SyncAnswer } from "@/lib/offline/types";

export const dynamic = "force-dynamic";

/**
 * Saves one bill made offline (ADR 0007). Idempotent: the laptop retries until it gets ok,
 * and the same bill is never saved twice. Stable URL on purpose: a laptop with an older cached
 * page must still be able to sync after a new version is deployed.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please log in again.", permanent: false } satisfies SyncAnswer, { status: 401 });
  const parsed = offlineBill.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: `This bill's data is not valid: ${parsed.error.issues[0]?.message ?? "unknown"}`, permanent: true } satisfies SyncAnswer,
      { status: 400 },
    );
  }
  const answer = await syncBill(parsed.data, user);
  return Response.json(answer, { status: answer.ok ? 200 : answer.permanent ? 422 : 500 });
}
