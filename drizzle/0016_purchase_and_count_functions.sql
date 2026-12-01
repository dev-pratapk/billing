-- Phase 8 (ADR 0016): purchase entry and stock count, each one call.

-- create_purchase(payload, user)
-- payload: { supplier, billNo?, billDate 'YYYY-MM-DD', note?, items: [{ variantId, qty, cost }] }
-- Adds stock for every line (stock_in movements linked to the purchase) and sets each item's
-- cost price to the cost on this bill. The same item twice on one bill is refused.
CREATE OR REPLACE FUNCTION create_purchase(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_supplier text := btrim(coalesce(payload->>'supplier', ''));
  v_bill_no  text := nullif(btrim(coalesce(payload->>'billNo', '')), '');
  v_note     text := nullif(btrim(coalesce(payload->>'note', '')), '');
  v_date     date;
  v_id       uuid;
  v_item     jsonb;
  v_qty      int;
  v_cost     numeric(10,2);
  v_total    numeric(12,2) := 0;
  v_count    int := 0;
  v_pieces   int := 0;
  v_mv_note  text;
BEGIN
  IF v_supplier = '' THEN
    RAISE EXCEPTION 'Write the supplier name' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_date := (payload->>'billDate')::date;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Bill date is not a valid date' USING ERRCODE = '22023';
  END;
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'Pick the bill date' USING ERRCODE = '22023';
  END IF;
  IF v_date > (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'Bill date cannot be in the future' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(payload->'items') <> 'array' OR jsonb_array_length(payload->'items') = 0 THEN
    RAISE EXCEPTION 'Add at least one item' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) <> count(DISTINCT i->>'variantId') FROM jsonb_array_elements(payload->'items') i) THEN
    RAISE EXCEPTION 'The same item is on the list twice. Add the quantities together.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO purchases (supplier, bill_no, bill_date, total, note, created_by)
  VALUES (v_supplier, v_bill_no, v_date, 0, v_note, p_user_id)
  RETURNING id INTO v_id;

  v_mv_note := 'Purchase: ' || v_supplier || coalesce(', bill ' || v_bill_no, '');

  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items') LOOP
    v_qty := (v_item->>'qty')::int;
    v_cost := (v_item->>'cost')::numeric;
    IF v_qty IS NULL OR v_qty < 1 THEN
      RAISE EXCEPTION 'Quantity must be 1 or more on every line' USING ERRCODE = '22023';
    END IF;
    IF v_cost IS NULL OR v_cost < 0 THEN
      RAISE EXCEPTION 'Cost must be 0 or more on every line' USING ERRCODE = '22023';
    END IF;

    UPDATE product_variants
       SET stock_qty = stock_qty + v_qty,
           cost_price = v_cost
     WHERE id = (v_item->>'variantId')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'An item on the list was not found' USING ERRCODE = '22023';
    END IF;

    INSERT INTO purchase_items (purchase_id, variant_id, qty, cost)
    VALUES (v_id, (v_item->>'variantId')::uuid, v_qty, v_cost);

    INSERT INTO stock_movements (variant_id, type, qty_change, ref_purchase_id, note, created_by)
    VALUES ((v_item->>'variantId')::uuid, 'stock_in', v_qty, v_id, v_mv_note, p_user_id);

    v_total := v_total + v_qty * v_cost;
    v_count := v_count + 1;
    v_pieces := v_pieces + v_qty;
  END LOOP;

  IF v_total > 99999999.99 THEN
    RAISE EXCEPTION 'The bill total is too large' USING ERRCODE = '22023';
  END IF;
  UPDATE purchases SET total = v_total WHERE id = v_id;

  RETURN jsonb_build_object('id', v_id, 'lines', v_count, 'pieces', v_pieces, 'total', v_total);
END;
$$;
--> statement-breakpoint

-- apply_stock_count(payload, user)
-- payload: { note?, items: [{ variantId, counted }] }
-- Sets each counted item's stock to the counted number. Only items that differ get an
-- 'adjustment' movement noted "Stock count". Items not on the list are left alone.
CREATE OR REPLACE FUNCTION apply_stock_count(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_item    jsonb;
  v_counted int;
  v_old     int;
  v_changed int := 0;
  v_same    int := 0;
  v_note    text := 'Stock count' || coalesce(': ' || nullif(btrim(coalesce(payload->>'note', '')), ''), '');
BEGIN
  IF jsonb_typeof(payload->'items') <> 'array' OR jsonb_array_length(payload->'items') = 0 THEN
    RAISE EXCEPTION 'Count at least one item' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) <> count(DISTINCT i->>'variantId') FROM jsonb_array_elements(payload->'items') i) THEN
    RAISE EXCEPTION 'The same item is in the count twice' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items') LOOP
    v_counted := (v_item->>'counted')::int;
    IF v_counted IS NULL OR v_counted < 0 THEN
      RAISE EXCEPTION 'Counted quantity must be 0 or more' USING ERRCODE = '22023';
    END IF;
    -- Lock the row so a sale at the same moment is not lost
    SELECT stock_qty INTO v_old FROM product_variants WHERE id = (v_item->>'variantId')::uuid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'An item in the count was not found' USING ERRCODE = '22023';
    END IF;
    IF v_old = v_counted THEN
      v_same := v_same + 1;
      CONTINUE;
    END IF;
    UPDATE product_variants SET stock_qty = v_counted WHERE id = (v_item->>'variantId')::uuid;
    INSERT INTO stock_movements (variant_id, type, qty_change, note, created_by)
    VALUES ((v_item->>'variantId')::uuid, 'adjustment', v_counted - v_old, v_note, p_user_id);
    v_changed := v_changed + 1;
  END LOOP;

  RETURN jsonb_build_object('changed', v_changed, 'same', v_same);
END;
$$;
