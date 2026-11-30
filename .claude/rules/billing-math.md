---
paths:
  - "src/lib/billing/**"
  - "src/app/(app)/page.tsx"
  - "src/app/(app)/bill*/**"
---
# Billing maths rules

- PLAN.md section 5 is the source of truth. Work in integer paise; convert at the edges only.
- Rounding: grand total to the nearest rupee, half up (₹10.50 → ₹11). round_off = grand − after_discount.
- Percent discounts round to the nearest paisa at the line level before summing.
- Caps: item discount ≤ gross; bill discount ≤ subtotal. Negative inputs are rejected, not clamped.
- Any change here needs a unit test first, and the existing tests must still pass unchanged.
