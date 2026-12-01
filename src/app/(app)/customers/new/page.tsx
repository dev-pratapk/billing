import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";
import { CustomerNew } from "../_components/customer-new";

export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage() {
  await requireUser();
  return (
    <>
      <Link href="/customers" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Customers
      </Link>
      <PageHeader title="Add customer" description="Save a customer before their first bill. The phone number is how bills find them." />
      <CustomerNew />
    </>
  );
}
