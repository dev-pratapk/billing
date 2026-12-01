"use server";

import { z } from "zod";
import { listProducts } from "@/lib/products/queries";
import { requireUserOrThrow } from "@/lib/session";
import type { LabelProduct } from "./_components/label-printer";
import { toLabelProduct } from "./label-items";

/** Products for the label picker: matches for a search, or the 30 newest when the box is empty. */
export async function searchLabelItems(q: string): Promise<LabelProduct[]> {
  await requireUserOrThrow();
  const term = z.string().max(100).catch("").parse(q).trim();
  const rows = await listProducts({ q: term || undefined, order: term ? "name" : "newest", limit: 30 });
  return rows.map(toLabelProduct);
}
