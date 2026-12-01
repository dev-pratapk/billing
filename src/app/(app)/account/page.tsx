import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";
import { PasswordForm } from "./_components/password-form";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireUser();
  return (
    <>
      <PageHeader title="My account" description={`${me.name} · ${me.email} · ${me.role === "owner" ? "Owner" : "Staff"}`} />
      <section className="max-w-xl space-y-3">
        <h2 className="text-lg font-semibold">Change password</h2>
        <PasswordForm />
      </section>
    </>
  );
}
