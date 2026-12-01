# 0011 · Shop logo: R2, PNG/JPEG only, added to the PDF at render time

**Status:** Accepted (2026-12-01).

## Context
PLAN 6.7 asks for a logo uploaded to R2 and shown on bills (P1-09, open since Phase 1).
Bills are drawn in the browser with jsPDF and stored in R2; the public link serves that stored PDF.

## Decision
- **Upload:** Settings → Logo. The browser sends the image itself to `POST /api/settings/logo`
  (login required). PNG or JPEG only, up to 500 KB, **checked by the first bytes of the file**, not
  the name or the browser's type. Stored at `logo/shop-<time>.<ext>`; `settings.logo_key` points to
  it; the old file is deleted after the new one is saved. `DELETE` removes it, `GET` serves it for
  the Settings preview (login required).
- **On the bill:** `prepareBill` reads the logo from R2 and adds it to the bill document as a data
  URL. The PDF draws it left of the shop name on A4 (up to 40 × 20 mm) and centred above it on
  80 mm (up to 50 × 14 mm), keeping its shape. A broken image is skipped, never stops the bill.
- **Bills already stored keep the look they had.** Changing the logo affects PDFs made after it.

## Rejected
- **SVG, WebP, GIF.** jsPDF does not draw them reliably; SVG can also carry scripts.
- **A public logo URL.** Not needed: the PDF already contains the image, and the Settings preview
  is for logged-in staff.
- **Resizing in the browser before upload.** 500 KB is plenty for a logo; the PDF scales it.

## Consequences
- `prepareBill` makes one R2 read per bill PDF; fine at this shop's volume.
- P1-09 is complete (logo, plus the bill-prefix-next-bill-only check added in the same change).
