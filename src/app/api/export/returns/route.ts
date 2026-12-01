import { getCurrentUser } from "@/lib/session";
import { range, returnsCsv } from "@/lib/export/build";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Please log in.", { status: 401 });
  if (user.role !== "owner") return new Response("Only the owner can export data.", { status: 403 });
  const sp = new URL(request.url).searchParams;
  const r = range(sp.get("from"), sp.get("to"));
  if (!r) return new Response("Bad date range.", { status: 400 });
  return new Response(await returnsCsv(r), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="returns_${r.from}_${r.to}.csv"` },
  });
}
