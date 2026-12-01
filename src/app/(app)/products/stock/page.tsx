import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StockForm } from "./_components/stock-form";

export const metadata: Metadata = { title: "Stock" };

export default function StockPage() {
  return (
    <>
      <Link href="/products" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Products
      </Link>
      <PageHeader title="Stock" description="Add stock, record returns and damage, or correct a count." />
      <StockForm />
    </>
  );
}
