# 0015 · Product setup: import, maker's barcodes, sizes × colours, copy, photo

**Status:** Accepted (2026-12-01). Phase 8 (docs/phase-8-plan.md).

## Context
The product review (docs/product-review.md) showed a new shop cannot start quickly: hundreds of items
typed one by one, a kurti in 4 sizes × 3 colours typed as 12 rows, packed goods whose own barcode
could not be scanned, and no way to tell similar items apart at the counter.

## Decision
- **Import from Excel or CSV** (owner). One row per size/colour; same product name = one product.
  The file is read **in the browser** (`read-excel-file` for .xlsx, loaded only on the import page;
  our own CSV reader), checked **on the server** with the same code (`src/lib/products/import.ts`)
  plus database checks, and shown as a preview with a plain reason per bad row. Import saves all good
  products in **one call** (`import_products`), creating new categories (matched without case).
  - Products with any problem are **skipped and listed**, the rest are saved: the owner fixes a few
    rows instead of the whole file.
  - A product name that already exists is **skipped**, so importing the same file twice never
    doubles products or stock.
  - The header row is found by its names, so a title row above it is fine; common names work
    (Name/Item, Colour/Color, Price/Rate, Stock/Qty).
- **Maker's barcode:** a size/colour may have its own barcode (typed or scanned). It must not match
  any other item's barcode **or** VGR code, without regard to case (`check_barcode_free`), because
  billing finds items by either. The VGR code stays the item's own code; labels print the barcode
  the item is scanned by. Letters, digits and `. _ / -` only.
- **Sizes × colours:** a helper on the product form makes every combination with one price, MRP,
  cost and opening stock; combinations already in the list are not repeated.
- **Copy product:** opens Add product filled from another product, without stock, codes or barcodes.
- **Photo:** one per product, shrunk in the browser to 800 px JPEG before upload (phone photos are
  several MB), stored in R2 (`products.image_key`), served to logged-in users, shown on product
  cards, the product page and New Bill search results. Not in the offline laptop copy.

## Rejected
- **Updating existing products from the import** (prices, stock). Risky to do silently; stock has
  its own audited screens. Can be added later as a separate "price update" import.
- **Parsing Excel on the server.** The Worker size limit (3 MB) and the fact the browser already has
  the file; the server still checks every row.
- **Several photos per product.** One is enough to recognise an item.

## Consequences
- `create_product` / `update_product` accept `barcode` per variant (migration 0014).
- Scanning a maker's barcode in New Bill, Stock and labels works like a VGR code.
