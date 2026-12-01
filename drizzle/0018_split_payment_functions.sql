-- Split payment (ADR 0017): every bill keeps its money per mode in invoice_payments.

-- Saves the payment rows of a new bill.
--   p_mode 'cash' | 'upi' | 'card': one row for the whole bill (none for a ₹0 bill).
--   p_mode 'mixed': p_payments = [{ "mode": "cash", "amount": 500.00 }, ...], two or more modes,
--   each once, amounts above 0. p_strict: the amounts must add up to the bill (online bills);
--   offline bills are saved as typed (never refused) and flagged in TS.
CREATE OR REPLACE FUNCTION save_invoice_payments(p_invoice_id uuid, p_mode text, p_total numeric, p_payments jsonb, p_strict boolean)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_sum numeric(12,2);
  v_n   int;
  v_rows int;
BEGIN
  IF p_mode IN ('cash', 'upi', 'card') THEN
    IF p_total > 0 THEN
      INSERT INTO invoice_payments (invoice_id, mode, amount) VALUES (p_invoice_id, p_mode, p_total);
    END IF;
    RETURN;
  END IF;
  IF p_mode IS DISTINCT FROM 'mixed' THEN
    RAISE EXCEPTION 'Pick cash, UPI, card or split' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Split payment has no amounts' USING ERRCODE = '22023';
  END IF;
  SELECT count(*), count(DISTINCT p->>'mode'), coalesce(sum((p->>'amount')::numeric), 0)
    INTO v_rows, v_n, v_sum
    FROM jsonb_array_elements(p_payments) p;
  IF v_rows <> v_n THEN
    RAISE EXCEPTION 'Each payment mode can be used once in a split' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_payments) p
              WHERE p->>'mode' NOT IN ('cash', 'upi', 'card') OR (p->>'amount')::numeric <= 0) THEN
    RAISE EXCEPTION 'Each split amount must be above 0 and paid by cash, UPI or card' USING ERRCODE = '22023';
  END IF;
  IF p_strict AND v_n < 2 THEN
    RAISE EXCEPTION 'A split needs two or more payment modes' USING ERRCODE = '22023';
  END IF;
  IF p_strict AND v_sum <> p_total THEN
    RAISE EXCEPTION 'Split amounts add up to %, the bill is %', v_sum, p_total USING ERRCODE = '22023';
  END IF;
  INSERT INTO invoice_payments (invoice_id, mode, amount)
  SELECT p_invoice_id, p->>'mode', (p->>'amount')::numeric FROM jsonb_array_elements(p_payments) p;
END;
$$;
--> statement-breakpoint
-- Every existing bill gets its one payment row (bills so far had a single mode).
INSERT INTO invoice_payments (invoice_id, mode, amount)
SELECT id, payment_mode, grand_total FROM invoices
 WHERE payment_mode IN ('cash', 'upi', 'card') AND grand_total > 0
   AND NOT EXISTS (SELECT 1 FROM invoice_payments ip WHERE ip.invoice_id = invoices.id);
--> statement-breakpoint
-- create_invoice as in 0012, plus the payment rows.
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
  v_client      uuid := nullif(payload->>'client_id', '')::uuid;
  v_existing    invoices%ROWTYPE;
BEGIN
  -- Same bill sent again (the answer to the first save was lost): return it, change nothing.
  IF v_client IS NOT NULL THEN
    SELECT * INTO v_existing FROM invoices WHERE client_id = v_client;
    IF FOUND THEN
      RETURN jsonb_build_object('id', v_existing.id, 'invoice_no', v_existing.invoice_no,
                                'share_token', v_existing.share_token, 'duplicate', true);
    END IF;
  END IF;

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
    bill_discount_amount, round_off, grand_total, payment_mode, share_token, created_by, client_id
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
    p_user_id,
    v_client
  )
  RETURNING id INTO v_invoice_id;

  -- Payments: one row per mode (ADR 0017). Split amounts must add up to the bill.
  PERFORM save_invoice_payments(v_invoice_id, payload->>'payment_mode', (payload->>'grand_total')::numeric, payload->'payments', true);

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
    'share_token', v_token,
    'duplicate', false
  );
END;
$$;
--> statement-breakpoint
-- sync_offline_invoice as in 0011, plus the payment rows.
CREATE OR REPLACE FUNCTION sync_offline_invoice(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_client     uuid := (payload->>'client_id')::uuid;
  v_device     uuid := (payload->>'device_id')::uuid;
  v_seq        int  := (payload->>'seq')::int;
  v_existing   invoices%ROWTYPE;
  v_block      bill_number_blocks%ROWTYPE;
  v_invoice_no text;
  v_invoice_id uuid;
  v_token      text;
  v_customer   uuid;
  v_phone      text;
  v_item       jsonb;
  v_variant    uuid;
  v_qty        int;
  v_note       text := nullif(payload->>'review_note', '');
  v_review     boolean := coalesce((payload->>'needs_review')::boolean, false);
BEGIN
  IF v_client IS NULL OR v_device IS NULL OR v_seq IS NULL THEN
    RAISE EXCEPTION 'Offline bill is missing its id, laptop or number' USING ERRCODE = '22023';
  END IF;

  -- Already saved (a retry after a dropped connection): return it, change nothing.
  SELECT * INTO v_existing FROM invoices WHERE client_id = v_client;
  IF FOUND THEN
    RETURN jsonb_build_object('id', v_existing.id, 'invoice_no', v_existing.invoice_no,
                              'share_token', v_existing.share_token, 'duplicate', true);
  END IF;

  IF jsonb_typeof(payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'items') = 0 THEN
    RAISE EXCEPTION 'Bill has no items' USING ERRCODE = '22023';
  END IF;

  -- The number must be one this laptop reserved
  SELECT * INTO v_block FROM bill_number_blocks
   WHERE device_id = v_device AND v_seq BETWEEN from_seq AND to_seq
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill number % was not reserved for this laptop', v_seq USING ERRCODE = '22023';
  END IF;
  v_invoice_no := v_block.prefix || '-' || lpad(v_seq::text, 4, '0');
  PERFORM 1 FROM invoices WHERE invoice_no = v_invoice_no;
  IF FOUND THEN
    RAISE EXCEPTION 'Bill number % is already used by another bill', v_invoice_no USING ERRCODE = '22023';
  END IF;
  -- A number voided while the bill was still waiting: the bill wins, the number is no longer void
  DELETE FROM void_bill_numbers WHERE invoice_no = v_invoice_no;
  IF FOUND THEN
    v_review := true;
    v_note := concat_ws(' ', v_note, 'Its number had been voided before the bill synced.');
  END IF;

  v_phone := nullif(payload#>>'{customer,phone}', '');
  IF v_phone IS NOT NULL THEN
    INSERT INTO customers (phone, name)
    VALUES (v_phone, nullif(payload#>>'{customer,name}', ''))
    ON CONFLICT (phone) DO UPDATE
      SET name = coalesce(customers.name, nullif(EXCLUDED.name, ''))
    RETURNING id INTO v_customer;
  END IF;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO invoices (
    invoice_no, invoice_date, customer_id, subtotal, bill_discount_type, bill_discount_value,
    bill_discount_amount, round_off, grand_total, payment_mode, share_token, created_by,
    client_id, offline_device_id, needs_review, review_note
  ) VALUES (
    v_invoice_no,
    coalesce((payload->>'invoice_date')::timestamptz, now()),
    v_customer,
    (payload->>'subtotal')::numeric,
    nullif(payload->>'bill_discount_type', ''),
    coalesce((payload->>'bill_discount_value')::numeric, 0),
    coalesce((payload->>'bill_discount_amount')::numeric, 0),
    coalesce((payload->>'round_off')::numeric, 0),
    (payload->>'grand_total')::numeric,
    payload->>'payment_mode',
    v_token,
    p_user_id,
    v_client,
    v_device,
    v_review,
    v_note
  )
  RETURNING id INTO v_invoice_id;

  -- Payments (ADR 0017). A paid bill is never refused: a split that does not add up is saved
  -- as typed and the bill is flagged for review in TS.
  PERFORM save_invoice_payments(v_invoice_id, payload->>'payment_mode', (payload->>'grand_total')::numeric, payload->'payments', false);

  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items') LOOP
    v_variant := nullif(v_item->>'variant_id', '')::uuid;
    v_qty := (v_item->>'qty')::int;
    -- A product deleted since the laptop copy: keep the line as a custom item
    IF v_variant IS NOT NULL THEN
      PERFORM 1 FROM product_variants WHERE id = v_variant;
      IF NOT FOUND THEN
        v_variant := NULL;
      END IF;
    END IF;
    INSERT INTO invoice_items (
      invoice_id, variant_id, item_name, mrp, qty, rate,
      discount_type, discount_value, discount_amount, line_total
    ) VALUES (
      v_invoice_id, v_variant, v_item->>'item_name', (v_item->>'mrp')::numeric, v_qty,
      (v_item->>'rate')::numeric, nullif(v_item->>'discount_type', ''),
      coalesce((v_item->>'discount_value')::numeric, 0),
      coalesce((v_item->>'discount_amount')::numeric, 0),
      (v_item->>'line_total')::numeric
    );
    IF v_variant IS NOT NULL THEN
      -- Stock may go negative on purpose (never block a sale).
      UPDATE product_variants SET stock_qty = stock_qty - v_qty WHERE id = v_variant;
      INSERT INTO stock_movements (variant_id, type, qty_change, ref_invoice_id, note, created_by)
      VALUES (v_variant, 'sale', -v_qty, v_invoice_id, 'Sold offline', p_user_id);
    END IF;
  END LOOP;

  UPDATE offline_devices SET last_seen_at = now() WHERE id = v_device;
  RETURN jsonb_build_object('id', v_invoice_id, 'invoice_no', v_invoice_no, 'share_token', v_token, 'duplicate', false);
END;
$$;
