import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/session";
import { CustomerNew } from "../_components/customer-new";

export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage() {
  await requireUser();
  return (
    <>
      <PageHeader back={{ href: "/customers", label: "Customers" }} title="Add customer" description="Save a customer before their first bill. The phone number is how bills find them." />
      <CustomerNew />
    </>
  );
}
