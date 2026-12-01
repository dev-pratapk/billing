import { z } from "zod";

/** Return window choices shown in Settings. "none" means no limit (stored as null). */
export const RETURN_WINDOW_OPTIONS = [
  { value: "7", label: "7 days" },
  { value: "15", label: "15 days" },
  { value: "30", label: "30 days" },
  { value: "none", label: "No limit" },
] as const;

export const REFUND_PERMISSION_OPTIONS = [
  { value: "owner", label: "Only the owner" },
  { value: "anyone", label: "Anyone logged in (staff too)" },
] as const;

export const returnSettingsInput = z.object({
  returnWindow: z.enum(["7", "15", "30", "none"], { message: "Pick a return window" }),
  refundPermission: z.enum(["owner", "anyone"], { message: "Pick who may give a refund" }),
});

export function returnWindowToDays(v: "7" | "15" | "30" | "none"): number | null {
  return v === "none" ? null : Number(v);
}

export function daysToReturnWindow(days: number | null): "7" | "15" | "30" | "none" {
  if (days === null) return "none";
  if (days === 7 || days === 30) return String(days) as "7" | "30";
  return "15";
}
