-- create_invoice accepts an optional client_id (ADR 0007): the laptop sends one id per bill, so a save
-- that is retried (online, or later from the offline outbox) never makes a second bill.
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
