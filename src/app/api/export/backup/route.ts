import { getCurrentUser } from "@/lib/session";
import { backupZip } from "@/lib/export/build";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getCurrentUser())) return new Response("Please log in.", { status: 401 });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const zip = await backupZip();
  return new Response(zip.buffer as ArrayBuffer, {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="vgr-backup_${day}.zip"`, "cache-control": "no-store" },
  });
}
