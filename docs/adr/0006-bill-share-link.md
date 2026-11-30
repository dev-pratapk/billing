# 0006 · Bill links via /b/{token}, not R2 presigned URLs

**Status:** Accepted (2026-11-30)

## Context
Customers get a link to their bill PDF on WhatsApp. R2 presigned URLs expire after at most 7 days;
customers open old bills months later.

## Decision
Each invoice gets a random 64-hex-char `share_token` (from `create_invoice`). `GET /b/{token}` looks
it up and streams the PDF from R2 through the binding. It is the only route that works without login.

## Consequences
- Links never expire; clearing `share_token` revokes one.
- Anyone with the link can see that bill (name, phone, items). Acceptable for a shop bill; never put
  more than the bill itself behind this route.
