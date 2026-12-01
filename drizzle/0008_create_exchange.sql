-- Exchange (ADR 0012): items come back from one bill and new items go out on a new bill, together.
-- create_return now also accepts refund_mode 'exchange' (the credit is used on the new bill).
CREATE OR REPLACE FUNCTION create_return(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_inv        invoices%ROWTYPE;
  v_window     int;
  v_return_id  uuid;
  v_item       jsonb;
  v_ii         invoice_items%ROWTYPE;
  v_returned   int;
  v_refunded   numeric(12,2);
  v_qty        int;
  v_refund     numeric(12,2);
  v_total      numeric(12,2) := 0;
  v_note       text := nullif(btrim(coalesce(payload->>'note', '')), '');
BEGIN
  IF jsonb_typeof(payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'items') = 0 THEN
    RAISE EXCEPTION 'Pick at least one item to return' USING ERRCODE = '22023';
  END IF;
  -- 'exchange' only comes from create_exchange: the credit is used on the new bill (ADR 0012)
  IF coalesce(payload->>'refund_mode', '') NOT IN ('cash', 'upi', 'card', 'exchange') THEN
    RAISE EXCEPTION 'Refund mode must be cash, UPI or card' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv FROM invoices WHERE id = (payload->>'invoice_id')::uuid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.status <> 'paid' THEN
    RAISE EXCEPTION 'A cancelled bill cannot be returned' USING ERRCODE = '22023';
  END IF;

  SELECT return_window_days INTO v_window FROM settings WHERE id = 1;
  IF v_window IS NOT NULL AND now() > v_inv.invoice_date + make_interval(days => v_window) THEN
    RAISE EXCEPTION 'The return window of % days for this bill has passed', v_window USING ERRCODE = '22023';
  END IF;

  INSERT INTO returns (invoice_id, refund_amount, refund_mode, note, created_by)
  VALUES (v_inv.id, 0, payload->>'refund_mode', v_note, p_user_id)
  RETURNING id INTO v_return_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items') LOOP
    SELECT * INTO v_ii FROM invoice_items
     WHERE id = (v_item->>'invoice_item_id')::uuid AND invoice_id = v_inv.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'An item does not belong to this bill' USING ERRCODE = '22023';
    END IF;

    v_qty := (v_item->>'qty')::int;
    IF v_qty IS NULL OR v_qty < 1 THEN
      RAISE EXCEPTION 'Return quantity must be 1 or more' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(sum(qty), 0), coalesce(sum(refund_amount), 0)
      INTO v_returned, v_refunded
      FROM return_items WHERE invoice_item_id = v_ii.id;

    IF v_qty > v_ii.qty - v_returned THEN
      RAISE EXCEPTION '% can only return % more', v_ii.item_name, v_ii.qty - v_returned USING ERRCODE = '22023';
    END IF;

    v_refund := (v_item->>'refund_amount')::numeric(12,2);
    IF v_refund < 0 THEN
      RAISE EXCEPTION 'Refund cannot be negative' USING ERRCODE = '22023';
    END IF;
    IF v_refund > v_ii.line_total - v_refunded THEN
      RAISE EXCEPTION 'Refund for % is more than was paid for it', v_ii.item_name USING ERRCODE = '22023';
    END IF;

    INSERT INTO return_items (return_id, invoice_item_id, qty, refund_amount)
    VALUES (v_return_id, v_ii.id, v_qty, v_refund);
    v_total := v_total + v_refund;

    IF v_ii.variant_id IS NOT NULL THEN
      UPDATE product_variants SET stock_qty = stock_qty + v_qty WHERE id = v_ii.variant_id;
      INSERT INTO stock_movements (variant_id, type, qty_change, ref_invoice_id, note, created_by)
      VALUES (v_ii.variant_id, 'return', v_qty, v_inv.id, 'Returned by customer', p_user_id);
    END IF;
  END LOOP;

  UPDATE returns SET refund_amount = v_total WHERE id = v_return_id;

  RETURN jsonb_build_object('return_id', v_return_id, 'refund_amount', v_total);
END;
$$;
--> statement-breakpoint
-- p_return = create_return payload without refund_mode; p_bill = create_invoice payload.
-- Both run in this one transaction: if the new bill fails, the return is not saved either.
CREATE OR REPLACE FUNCTION create_exchange(p_return jsonb, p_bill jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_ret  jsonb;
  v_bill jsonb;
BEGIN
  IF jsonb_typeof(p_bill->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_bill->'items') = 0 THEN
    RAISE EXCEPTION 'Add at least one new item for the exchange' USING ERRCODE = '22023';
  END IF;
  v_ret := create_return(p_return || jsonb_build_object('refund_mode', 'exchange'), p_user_id);
  v_bill := create_invoice(p_bill, p_user_id);
  UPDATE returns SET exchange_invoice_id = (v_bill->>'id')::uuid WHERE id = (v_ret->>'return_id')::uuid;
  RETURN jsonb_build_object('return_id', v_ret->'return_id', 'credit', v_ret->'refund_amount', 'bill', v_bill);
END;
$$;
