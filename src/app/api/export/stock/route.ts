import { getCurrentUser } from "@/lib/session";
import { stockCsv } from "@/lib/export/build";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Please log in.", { status: 401 });
  if (user.role !== "owner") return new Response("Only the owner can export data.", { status: 403 });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return new Response(await stockCsv(), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="stock_${day}.csv"` },
  });
}
