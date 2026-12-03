import { getCurrentUser } from "@/lib/session";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { backupZip } from "@/lib/export/build";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Please log in.", { status: 401 });
  if (user.role !== "owner") return new Response("Only the owner can export data.", { status: 403 });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const zip = await backupZip();
  // The Dashboard reminds the owner when this gets old
  await getDb().update(schema.settings).set({ lastBackupAt: new Date() }).where(eq(schema.settings.id, 1));
  return new Response(zip.buffer as ArrayBuffer, {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="vgr-backup_${day}.zip"`, "cache-control": "no-store" },
  });
}
