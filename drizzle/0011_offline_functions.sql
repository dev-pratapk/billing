-- Offline billing on the counter laptop (ADR 0007, Phase 7).
-- Reserves bill numbers for a laptop: moves the gapless counter forward by p_count and records the
-- block. Numbers in a block are used only by that laptop's offline bills, or voided when it is retired.
CREATE OR REPLACE FUNCTION reserve_bill_numbers(p_device_id uuid, p_count int)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_from   int;
  v_to     int;
  v_prefix text;
  v_id     uuid;
BEGIN
  IF p_count IS NULL OR p_count < 1 OR p_count > 500 THEN
    RAISE EXCEPTION 'Reserve between 1 and 500 numbers' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM offline_devices WHERE id = p_device_id AND retired_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This laptop is not set up for offline billing' USING ERRCODE = '22023';
  END IF;
  UPDATE settings SET last_invoice_seq = last_invoice_seq + p_count WHERE id = 1
  RETURNING last_invoice_seq - p_count + 1, last_invoice_seq, bill_prefix INTO v_from, v_to, v_prefix;
  INSERT INTO bill_number_blocks (device_id, prefix, from_seq, to_seq)
  VALUES (p_device_id, v_prefix, v_from, v_to)
  RETURNING id INTO v_id;
  UPDATE offline_devices SET last_seen_at = now() WHERE id = p_device_id;
  RETURN jsonb_build_object('block_id', v_id, 'prefix', v_prefix, 'from_seq', v_from, 'to_seq', v_to);
END;
$$;
--> statement-breakpoint
-- Saves one bill made offline. payload = create_invoice payload plus:
--   client_id (uuid from the laptop), device_id, block_id, seq (reserved number), invoice_date,
--   needs_review (bool), review_note (text|null).
-- Idempotent: the same client_id again returns the saved bill ("duplicate": true).
-- Never refuses a paid bill for its money: totals are checked in TS and flagged with needs_review.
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
--> statement-breakpoint
-- Turns offline billing off for a laptop: every reserved number it never used becomes void.
CREATE OR REPLACE FUNCTION retire_offline_device(p_device_id uuid)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_block bill_number_blocks%ROWTYPE;
  v_no    text;
  v_void  int := 0;
BEGIN
  PERFORM 1 FROM offline_devices WHERE id = p_device_id AND retired_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This laptop is not set up for offline billing' USING ERRCODE = '22023';
  END IF;
  FOR v_block IN SELECT * FROM bill_number_blocks WHERE device_id = p_device_id LOOP
    FOR s IN v_block.from_seq .. v_block.to_seq LOOP
      v_no := v_block.prefix || '-' || lpad(s::text, 4, '0');
      IF NOT EXISTS (SELECT 1 FROM invoices WHERE invoice_no = v_no) THEN
        INSERT INTO void_bill_numbers (invoice_no, device_id, reason)
        VALUES (v_no, p_device_id, 'Reserved for an offline laptop and not used')
        ON CONFLICT (invoice_no) DO NOTHING;
        v_void := v_void + 1;
      END IF;
    END LOOP;
  END LOOP;
  UPDATE offline_devices SET retired_at = now() WHERE id = p_device_id;
  RETURN jsonb_build_object('voided', v_void);
END;
$$;
