/**
 * Indian mobile numbers, stored as exactly 10 digits (PLAN.md section 4).
 * Accepts what staff actually type: "+91 98765 43210", "098765-43210", "9876543210".
 * Returns null when it cannot be a 10-digit mobile number.
 */
export function normalisePhone(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^\d{10}$/.test(digits) ? digits : null;
}
