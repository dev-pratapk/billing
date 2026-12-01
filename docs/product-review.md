# Product review: a new owner's first session (2026-12-01)

Done on an empty shop (fresh database), desktop 1280 px and phone 412 px, walking through what a
new owner does after the first login: shop details → products → barcode labels → stock → first bill
→ bills, customers, dashboard. Screens were checked by eye, not only by tests.

## Fixed in this review

| Area | What was wrong | Now |
|---|---|---|
| First login | Empty New Bill, no hint what to do first | "Getting started" card (owner, until the first bill): shop details, add products, print labels, staff logins, with ticks |
| New Bill | No help with change for cash | "Cash received" box under Cash: "Give back ₹350.00" / "Short by ₹150.00" (screen only, not saved) |
| Stock screen | Blank page with only a search box | "Low stock now" and "Recent stock changes" lists under the search |
| Products list | Only the name was a link | Each card has **Labels** and **Edit** buttons |
| Products (phone) | Search, category, sort each took a full row | Category and sort share a row |
| Bills (phone) | 7 filter fields pushed every bill below the fold | Search always shown; dates/payment/status behind **Filters (n)** |
| Bills (desktop) | Search box too narrow, placeholder cut off | Search is the full first row |
| Labels | Code text not centred under the barcode; no MRP | Centred; MRP printed struck through when above the price |
| Print | "Saved" pop-ups showed in the label print-out | Pop-ups never print |
| Settings | One very long page | Jump links to each section |
| Dashboard (phone) | 4 cards one per row | 2 per row |
| Sticky bars | Save / Print bars blended into the content behind | Border and shadow |
| Words | "1 bills", "1 customers" | "1 bill", "1 customer" everywhere |
| Login | No help for a forgotten password | "Ask the owner to set a new one" |

## Still missing, seen from the owner's side (needs a decision)

**Setting up products**
1. **Import from Excel/CSV.** A shop with hundreds of items must add them one by one today.
2. **Sizes × colours in one go.** A kurti in S/M/L/XL × 3 colours is 12 rows typed by hand.
3. **Use the barcode already on an item.** Barcode is always our own VGR code; packed goods with a
   maker's barcode can't be scanned as-is.
4. **Copy a product** (same item, new colour lot) and **product photo** for staff to recognise items.

**Labels**
5. **Download labels as PDF** (today: print dialog → "Save as PDF").
6. **More label sizes** (only A4 65-up and 50×25 mm thermal today).
7. **Print labels after stock in** ("10 pcs added → print 10 labels").

**Stock**
8. **Purchase entry:** one supplier bill with many items and costs (today stock in is one item at a time).
9. **Stock count:** walk the shelves and correct many counts quickly.
10. **Stock value** at cost and at selling price.

**Billing**
11. **Split payment** (part cash, part UPI).
12. **Credit / pay later** with a customer balance.
13. **GST invoice** (needs the shop's GST decision).
14. **Hold a bill** while serving another customer.

**Customers**
15. **Add a customer directly** (today only through a bill).
