"use client";

import Link from "next/link";
import { Boxes, ChevronDown, FileSpreadsheet, Tag } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The less used product jobs, in one menu next to "Add product". */
export function ProductsMenu({ owner }: { owner: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "outline", size: "xl" })}>
        More <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuItem className="h-11 text-base" render={<Link href="/products/stock" />}>
          <Boxes /> Stock in / adjust
        </DropdownMenuItem>
        <DropdownMenuItem className="h-11 text-base" render={<Link href="/products/labels" />}>
          <Tag /> Print labels
        </DropdownMenuItem>
        {owner && (
          <DropdownMenuItem className="h-11 text-base" render={<Link href="/products/import" />}>
            <FileSpreadsheet /> Import from Excel
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
