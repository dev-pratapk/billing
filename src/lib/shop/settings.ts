import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { normalisePhone } from "@/lib/phone";

export const DEFAULT_WHATSAPP_TEMPLATE =
  "Hi {name}, thank you for shopping at VGR Boutique!\nBill No: {invoice_no} | Amount: ₹{grand_total}\nView your bill: {bill_link}";

/** The single settings row (id = 1, created by the Phase 0 migration). */
export async function getShopSettings() {
  const [row] = await getDb().select().from(schema.settings).where(eq(schema.settings.id, 1)).limit(1);
  return row;
}

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long`)
    .transform((v) => v || null);

const phoneField = (label: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = normalisePhone(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: `${label}: type 10 digits, e.g. 9787698830` });
        return z.NEVER;
      }
      return n;
    });

export const shopSettingsInput = z.object({
  shopName: z.string().trim().min(2, "Shop name is needed").max(80),
  address: optionalText(200, "Address"),
  phone1: phoneField("Phone 1"),
  phone2: phoneField("Phone 2"),
  billPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,6}$/, "Bill prefix: 1 to 6 letters or digits, e.g. VGR"),
  billFooter: optionalText(120, "Bill footer"),
  whatsappTemplate: z
    .string()
    .trim()
    .min(10, "The WhatsApp message is too short")
    .max(800, "The WhatsApp message is too long")
    .refine((t) => t.includes("{bill_link}"), "The WhatsApp message must include {bill_link}"),
  lowStockDefault: z.coerce
    .number({ message: "Low-stock alert must be a number" })
    .int("Low-stock alert must be a whole number")
    .min(0)
    .max(999),
});
