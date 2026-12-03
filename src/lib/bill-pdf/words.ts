/**
 * An amount in words for the bill, Indian way: "Rupees Five Thousand Eight Hundred Ninety-Nine Only".
 * Lakh and crore are used (not million). Paise: "… and Fifty Paise". Works for 0 to 99,99,99,999.99.
 */

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below100(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? below100(r) : ""].filter(Boolean).join(" ");
}

export function amountInWords(value: string | number): string {
  const total = Math.round(Math.abs(Number(value)) * 100);
  if (!Number.isFinite(total)) return "";
  const rupees = Math.floor(total / 100);
  const paise = total % 100;
  if (rupees > 999_999_999) return ""; // beyond what a bill can hold
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1000);
  const rest = rupees % 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  const rupeeText = parts.length ? parts.join(" ") : "Zero";
  return `Rupees ${rupeeText}${paise ? ` and ${below100(paise)} Paise` : ""} Only`;
}
