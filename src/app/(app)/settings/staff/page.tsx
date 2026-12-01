import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { listUsers } from "@/lib/staff/manage";
import { StaffManager } from "./_components/staff-manager";

export const metadata: Metadata = { title: "Staff logins" };

export default async function StaffPage() {
  const me = await requireOwner();
  const users = await listUsers();
  return (
    <>
      <Link href="/settings" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Settings
      </Link>
      <PageHeader title="Staff logins" description="Give each person at the counter their own login. Turn a login off when someone leaves." />
      <StaffManager
        meId={me.id}
        users={users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active }))}
      />
    </>
  );
}
