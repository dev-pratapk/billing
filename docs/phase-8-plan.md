# Phase 8 plan: shop setup, labels, stock and counter tools

From the product review (docs/product-review.md). Owner chose everything except credit and GST.

## Products
- **Import** (Products → Import, owner): download a CSV template (opens in Excel), fill it, upload
  CSV or Excel (.xlsx). One row per size/colour; rows with the same product name become one product.
  Columns: Product name*, Category, Description, Colour, Size, Selling price*, MRP, Cost price,
  Opening stock, Low-stock alert, Barcode. The file is read in the browser, checked on the server, and
  shown as a preview with a plain reason on every bad row. Importing saves all good products in one
  database call (`import_products`), new categories are created, and products whose rows have
  problems are skipped and listed. A product name that already exists is skipped (add colours from
  its page) so an import run twice never doubles stock.
- **Sizes × colours**: on Add/Edit product, type colours and sizes ("Red, Green" × "S, M, L"), one
  price, MRP and opening stock, and the rows are made. Existing combinations are not repeated.
- **Maker's barcode** (optional per size/colour): if an item already has a printed barcode, type or
  scan it; billing finds the item by it. Must not clash with any other barcode or VGR code. The VGR
  code stays the item's own code. Labels print the barcode the item is scanned by.
- **Copy product**: "Copy" on a product opens Add product filled in (no stock, no barcodes).
- **Photo**: one photo per product, made smaller in the browser (max 800 px JPEG), stored in R2,
  shown on product cards, the product page and New Bill search results.

## Labels
- **Download PDF** of exactly what would print (same layout), for the owner or a print shop.
- **More sizes**: A4 sheets 65-up (38.1×21.2), 40-up (52.5×29.7), 24-up (63.5×33.9); thermal rolls
  50×25, 38×25, and 2-across 38×25. One table of sizes drives both print and PDF.
- **After stock in / purchase**: "Print N labels" opens the label screen with those items and counts.

## Stock
- **Purchase entry** (owner, since it shows costs): supplier, supplier bill no., date, many lines
  (scan or search, qty, cost each). Saved in one call (`create_purchase`): stock goes up with
  `stock_in` movements linked to the purchase, and the item's cost price is updated. Purchases list.
- **Stock count** (owner): scan items (each scan +1) or type the counted number; shows counted vs
  system and the difference. The list is kept on the device until applied, so a reload loses nothing.
  "Apply" corrects only the items counted, in one call (`apply_stock_count`), as `adjustment`
  movements noted "Stock count".
- **Stock value** on the Stock screen (owner): pieces, value at selling price, value at cost (and how
  many items have no cost price).

## Billing and customers
- **Split payment**: "Split" next to Cash/UPI/Card; type the amounts, they must add up to the bill.
  Every bill stores its payments in `invoice_payments` (one row for a single mode, several for a
  split; existing bills back-filled). Reports, day end and payment split read amounts per mode.
  The PDF prints "Cash ₹500 + UPI ₹700". Offline bills support it too.
- **Hold bill**: "Hold" keeps the current bill on this device and clears the screen; "Held (2)"
  shows them to resume. Kept in the browser for 2 days (not a sale, nothing on the server).
- **Add customer** from Customers (name, phone, address, notes).
