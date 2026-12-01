import { z } from "zod";

/** Up to 7 digits before the point, up to 2 after: "1200", "1200.5", "899.99". */
const MONEY = /^\d{1,7}(\.\d{1,2})?$/;
const WHOLE = /^\d{1,6}$/;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .transform((v) => v || null);

const optionalMoney = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || MONEY.test(v), `${label} must be a number like 1200 or 1200.50`)
    .transform((v) => (v === "" ? null : Number(v)));

const optionalWhole = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || WHOLE.test(v), `${label} must be a whole number`)
    .transform((v) => (v === "" ? null : Number(v)));

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .default("")
  .refine((v) => v === "" || z.uuid().safeParse(v).success, "Something in the form is out of date. Reload and try again.")
  .transform((v) => v || null);

export const variantInput = z.object({
  /** Existing variant id when editing; empty for a new row. */
  id: optionalUuid,
  /** Turned off to stop selling a size/colour without losing its history. */
  isActive: z.boolean().default(true),
  size: optionalText(30),
  color: optionalText(40),
  mrp: optionalMoney("MRP"),
  sellingPrice: z
    .string()
    .trim()
    .min(1, "Selling price is required")
    .refine((v) => MONEY.test(v), "Selling price must be a number like 1200 or 1200.50")
    .transform(Number),
  costPrice: optionalMoney("Cost price"),
  openingStock: z
    .string()
    .trim()
    .refine((v) => v === "" || WHOLE.test(v), "Opening stock must be a whole number")
    .transform((v) => (v === "" ? 0 : Number(v))),
  lowStockThreshold: optionalWhole("Low-stock alert"),
  /** Maker's barcode; empty = the item's own VGR code. */
  barcode: z
    .string()
    .trim()
    .max(40, "Barcode is too long")
    .refine((v) => v === "" || /^[A-Za-z0-9._/-]+$/.test(v), "Barcode: use only letters and digits")
    .optional()
    .default("")
    .transform((v) => v || null),
});

export const productInput = z
  .object({
    name: z.string().trim().min(2, "Product name is needed").max(120, "Keep the name under 120 characters"),
    isActive: z.boolean().default(true),
    categoryId: z
      .string()
      .trim()
      .refine((v) => v === "" || z.uuid().safeParse(v).success, "Pick a valid category")
      .transform((v) => v || null),
    description: optionalText(500),
    variants: z.array(variantInput).min(1, "Add at least one size or colour"),
  })
  .superRefine((p, ctx) => {
    // Same size+colour twice is a mistake. The SQL function also checks; this gives an instant message.
    const seen = new Set<string>();
    p.variants.forEach((v, i) => {
      const key = `${(v.size ?? "").toLowerCase()}|${(v.color ?? "").toLowerCase()}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", i],
          message: "Two rows have the same size and colour",
        });
      }
      seen.add(key);
    });
  });

export type ProductInput = z.infer<typeof productInput>;

export const categoryName = z
  .string()
  .trim()
  .min(2, "Category name is needed")
  .max(40, "Keep the category name under 40 characters");
