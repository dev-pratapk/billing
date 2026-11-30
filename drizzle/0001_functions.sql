-- Custom SQL migration: sequences, seed rows and the atomic billing functions (PLAN.md section 4).
-- Statements are separated by drizzle breakpoints so each runs on its own.

CREATE SEQUENCE IF NOT EXISTS sku_seq START 1;
--> statement-breakpoint
INSERT INTO settings (id, shop_name, address, phone1, phone2, bill_prefix, bill_footer, whatsapp_template, low_stock_default)
VALUES (
  1,
  'VGR Boutique',
  'Service Road, Trichy–Chennai Rd, Veppur, Tamil Nadu 606304',
  '9787698830',
  '7092510256',
  'VGR',
  'Thank you! Visit again',
  E'Hi {name}, thank you for shopping at VGR Boutique!\nBill No: {invoice_no} | Amount: ₹{grand_total}\nView your bill: {bill_link}',
  3
)
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
INSERT INTO categories (name)
VALUES ('Saree'), ('Kurti'), ('Scrunchie'), ('Hamper'), ('Bouquet')
ON CONFLICT (name) DO NOTHING;
--> statement-breakpoint
-- Next SKU, e.g. VGR000123. Used as the default barcode (CODE128) too.
CREATE OR REPLACE FUNCTION next_sku() RETURNS text
LANGUAGE sql AS $$
  SELECT coalesce((SELECT bill_prefix FROM settings WHERE id = 1), 'VGR')
         || lpad(nextval('sku_seq')::text, 6, '0');
$$;
--> statement-breakpoint
-- Saves a bill in one transaction: invoice number, customer upsert, invoice + items,
-- stock decrement and stock_movements. Totals are computed and verified by the server
-- (lib/billing/calc.ts); this function re-checks that they add up.
--
-- payload = {
--   "customer": {"phone": "9876543210", "name": "Priya"} | null,
--   "subtotal": 1000.00, "bill_discount_type": "percent"|"amount"|null,
--   "bill_discount_value": 10, "bill_discount_amount": 100.00,
--   "round_off": 0.00, "grand_total": 900.00, "payment_mode": "cash",
--   "items": [{"variant_id": uuid|null, "item_name": "...", "mrp": 1200.00|null, "qty": 1,
--              "rate": 1000.00, "discount_type": null, "discount_value": 0,
--              "discount_amount": 0, "line_total": 1000.00}]
-- }
CREATE OR REPLACE FUNCTION create_invoice(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_invoice_id  uuid;
  v_invoice_no  text;
  v_token       text;
  v_customer_id uuid;
  v_phone       text;
  v_item        jsonb;
  v_variant_id  uuid;
  v_qty         int;
  v_sum_lines   numeric(12,2) := 0;
BEGIN
  IF jsonb_typeof(payload->'items') IS DISTINCT FROM 'array'
     OR jsonb_array_length(payload->'items') = 0 THEN
    RAISE EXCEPTION 'Bill has no items' USING ERRCODE = '22023';
  END IF;

  -- Totals sanity check
  SELECT coalesce(sum((i->>'line_total')::numeric), 0) INTO v_sum_lines
  FROM jsonb_array_elements(payload->'items') AS i;

  IF v_sum_lines <> (payload->>'subtotal')::numeric THEN
    RAISE EXCEPTION 'Subtotal % does not match item totals %', payload->>'subtotal', v_sum_lines
      USING ERRCODE = '22023';
  END IF;

  IF (payload->>'subtotal')::numeric
     - coalesce((payload->>'bill_discount_amount')::numeric, 0)
     + coalesce((payload->>'round_off')::numeric, 0)
     <> (payload->>'grand_total')::numeric THEN
    RAISE EXCEPTION 'Grand total does not add up' USING ERRCODE = '22023';
  END IF;

  -- Customer (optional, walk-in allowed)
  v_phone := nullif(payload#>>'{customer,phone}', '');
  IF v_phone IS NOT NULL THEN
    INSERT INTO customers (phone, name)
    VALUES (v_phone, nullif(payload#>>'{customer,name}', ''))
    ON CONFLICT (phone) DO UPDATE
      SET name = coalesce(nullif(EXCLUDED.name, ''), customers.name)
    RETURNING id INTO v_customer_id;
  END IF;

  -- Invoice number: gapless counter on the settings row. The row lock also serialises
  -- concurrent saves, and a failed save rolls the counter back with everything else.
  UPDATE settings SET last_invoice_seq = last_invoice_seq + 1 WHERE id = 1
  RETURNING bill_prefix || '-' || lpad(last_invoice_seq::text, 4, '0') INTO v_invoice_no;
  IF v_invoice_no IS NULL THEN
    RAISE EXCEPTION 'Settings row missing' USING ERRCODE = '22023';
  END IF;
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO invoices (
    invoice_no, customer_id, subtotal, bill_discount_type, bill_discount_value,
    bill_discount_amount, round_off, grand_total, payment_mode, share_token, created_by
  ) VALUES (
    v_invoice_no,
    v_customer_id,
    (payload->>'subtotal')::numeric,
    nullif(payload->>'bill_discount_type', ''),
    coalesce((payload->>'bill_discount_value')::numeric, 0),
    coalesce((payload->>'bill_discount_amount')::numeric, 0),
    coalesce((payload->>'round_off')::numeric, 0),
    (payload->>'grand_total')::numeric,
    payload->>'payment_mode',
    v_token,
    p_user_id
  )
  RETURNING id INTO v_invoice_id;

  -- Items, stock and movements
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items') LOOP
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;
    v_qty := (v_item->>'qty')::int;

    INSERT INTO invoice_items (
      invoice_id, variant_id, item_name, mrp, qty, rate,
      discount_type, discount_value, discount_amount, line_total
    ) VALUES (
      v_invoice_id,
      v_variant_id,
      v_item->>'item_name',
      (v_item->>'mrp')::numeric,
      v_qty,
      (v_item->>'rate')::numeric,
      nullif(v_item->>'discount_type', ''),
      coalesce((v_item->>'discount_value')::numeric, 0),
      coalesce((v_item->>'discount_amount')::numeric, 0),
      (v_item->>'line_total')::numeric
    );

    IF v_variant_id IS NOT NULL THEN
      -- Stock may go negative on purpose (never block a sale at the counter).
      UPDATE product_variants SET stock_qty = stock_qty - v_qty WHERE id = v_variant_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown product variant %', v_variant_id USING ERRCODE = '22023';
      END IF;

      INSERT INTO stock_movements (variant_id, type, qty_change, ref_invoice_id, created_by)
      VALUES (v_variant_id, 'sale', -v_qty, v_invoice_id, p_user_id);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_invoice_id,
    'invoice_no', v_invoice_no,
    'share_token', v_token
  );
END;
$$;
--> statement-breakpoint
-- Cancels a bill: marks it cancelled, restores stock, logs sale_cancel. Never deletes.
CREATE OR REPLACE FUNCTION cancel_invoice(p_invoice_id uuid, p_user_id text)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
  v_item   record;
BEGIN
  SELECT status INTO v_status FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found' USING ERRCODE = '22023';
  END IF;
  IF v_status = 'cancelled' THEN
    RAISE EXCEPTION 'Bill is already cancelled' USING ERRCODE = '22023';
  END IF;

  UPDATE invoices SET status = 'cancelled' WHERE id = p_invoice_id;

  FOR v_item IN
    SELECT variant_id, qty FROM invoice_items
    WHERE invoice_id = p_invoice_id AND variant_id IS NOT NULL
  LOOP
    UPDATE product_variants SET stock_qty = stock_qty + v_item.qty WHERE id = v_item.variant_id;
    INSERT INTO stock_movements (variant_id, type, qty_change, ref_invoice_id, created_by)
    VALUES (v_item.variant_id, 'sale_cancel', v_item.qty, p_invoice_id, p_user_id);
  END LOOP;
END;
$$;
