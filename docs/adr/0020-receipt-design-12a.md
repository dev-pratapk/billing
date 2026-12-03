# 0020 · 80 mm receipt: design 12A with the shop logo

**Status:** Accepted (2026-12-03). Chosen by the owner from mock-ups 1–12 (12A).

## Context
The old 80 mm bill was plain Helvetica with "Rs." (the standard PDF fonts have no ₹), no logo
treatment for a black-only printer and no way back to the bill. The owner wanted it to look like
a real shop bill, premium, with their logo, compact on the roll.

## Decision
- Layout 12A (`layoutThermal` in `src/lib/bill-pdf/render.ts`), header changed to the 12B style on
  the owner's request: logo on the left, the shop name in bold beside it, then address and phones; bill no / date, customer / "By <staff first name>"; table Item · Qty · Rate · Amount with
  the variant and struck-through MRP under the name; sub total, discount, round off; black TOTAL
  bar; how it was paid; "You saved ₹… today" box; QR to the bill link with "Scan for this bill on
  your phone." and the bill footer from Settings as the terms line; "Thank you! Visit again".
- The page is exactly as long as the bill: it is drawn once to measure, then on a page that tall.
- **Fonts embedded** (`fonts.ts`, SIL OFL): Manrope medium/bold/extra-bold (has ₹), Cinzel (TOTAL),
  Great Vibes ("Thank you!"), subset to the needed characters: about 106 KB, only in the browser
  PDF code and the WhatsApp sender, never in the Worker.
- **Logo for a black-only printer:** turned into greys in the browser (`thermal-logo.ts`): gold →
  mid grey, magenta/outlines darker, white/transparent stays paper. The printer dithers the greys.
- **QR** is drawn as vector squares from the bill's public link (`qrcode`), only when the bill has
  one (not for a bill made offline until it syncs).
- Settings → Logo: big designer files are made smaller in the browser before upload (PNG kept for
  transparency, JPEG on white as the last resort), so a 1–2 MB logo just works.
- A bill footer that starts with "Thank you" is not repeated next to the QR.

## Consequences
- The A4 bill and the WhatsApp link PDF keep the old layout until the owner picks a design for
  them (mock-ups 9–11 shown).
- Receipt PDFs are bigger (fonts and logo, ~0.3–0.7 MB) but are printed locally, not stored.
- The receipt on a real printer still has to be checked when the ATPOS HL-300 arrives (logo greys,
  80 mm width, margins).
