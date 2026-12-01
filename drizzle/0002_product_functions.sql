-- Product and stock functions (PLAN.md section 6.3, ADR 0002).
-- Every multi-row change is one call, so it is all-or-nothing.

-- Creates a product and its variants. Each variant gets an auto SKU (also its barcode).
-- Opening stock > 0 is logged as a 'stock_in' movement with note 'Opening stock'.
--
-- payload = {
--   "name": "Kanchi Cotton Saree", "category_id": uuid | null, "description": "..." | null,
--   "variants": [{ "size": null, "color": "Red", "mrp": 1500, "selling_price": 1200,
--                  "cost_price": 900, "opening_stock": 3, "low_stock_threshold": 2 }]
-- }
CREATE OR REPLACE FUNCTION create_product(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_product_id uuid;
  v_variant    jsonb;
  v_variant_id uuid;
  v_sku        text;
  v_opening    int;
  v_skus       jsonb := '[]'::jsonb;
  v_name       text := btrim(coalesce(payload->>'name', ''));
BEGIN
  IF v_name = '' THEN
    RAISE EXCEPTION 'Product name is required' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(payload->'variants') IS DISTINCT FROM 'array'
     OR jsonb_array_length(payload->'variants') = 0 THEN
    RAISE EXCEPTION 'Add at least one size/colour' USING ERRCODE = '22023';
  END IF;

  -- Same size + colour twice in one product is a mistake, not two variants.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(payload->'variants') AS v
    GROUP BY lower(btrim(coalesce(v->>'size', ''))), lower(btrim(coalesce(v->>'color', '')))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Two variants have the same size and colour' USING ERRCODE = '22023';
  END IF;

  IF payload->>'category_id' IS NOT NULL AND payload->>'category_id' <> ''
     AND NOT EXISTS (SELECT 1 FROM categories WHERE id = (payload->>'category_id')::uuid) THEN
    RAISE EXCEPTION 'Category not found' USING ERRCODE = '22023';
  END IF;

  INSERT INTO products (name, category_id, description)
  VALUES (
    v_name,
    nullif(payload->>'category_id', '')::uuid,
    nullif(btrim(coalesce(payload->>'description', '')), '')
  )
  RETURNING id INTO v_product_id;

  FOR v_variant IN SELECT * FROM jsonb_array_elements(payload->'variants') LOOP
    IF (v_variant->>'selling_price') IS NULL OR (v_variant->>'selling_price')::numeric < 0 THEN
      RAISE EXCEPTION 'Selling price is required for every size/colour' USING ERRCODE = '22023';
    END IF;
    v_opening := coalesce((v_variant->>'opening_stock')::int, 0);
    IF v_opening < 0 THEN
      RAISE EXCEPTION 'Opening stock cannot be negative' USING ERRCODE = '22023';
    END IF;

    v_sku := next_sku();

    INSERT INTO product_variants (
      product_id, size, color, sku, barcode, mrp, selling_price, cost_price,
      stock_qty, low_stock_threshold
    ) VALUES (
      v_product_id,
      nullif(btrim(coalesce(v_variant->>'size', '')), ''),
      nullif(btrim(coalesce(v_variant->>'color', '')), ''),
      v_sku,
      v_sku,
      (v_variant->>'mrp')::numeric,
      (v_variant->>'selling_price')::numeric,
      (v_variant->>'cost_price')::numeric,
      v_opening,
      (v_variant->>'low_stock_threshold')::int
    )
    RETURNING id INTO v_variant_id;

    IF v_opening > 0 THEN
      INSERT INTO stock_movements (variant_id, type, qty_change, note, created_by)
      VALUES (v_variant_id, 'stock_in', v_opening, 'Opening stock', p_user_id);
    END IF;

    v_skus := v_skus || jsonb_build_array(jsonb_build_object('variant_id', v_variant_id, 'sku', v_sku));
  END LOOP;

  RETURN jsonb_build_object('product_id', v_product_id, 'variants', v_skus);
END;
$$;
--> statement-breakpoint
-- Changes stock through one audited path.
--   p_type 'stock_in'    qty must be > 0  (supplier delivery)
--   p_type 'return'      qty must be > 0  (customer return to stock)
--   p_type 'damage'      qty must be < 0  (write-off)
--   p_type 'adjustment'  qty any non-zero (stock count correction)
-- Note is required for every type. Stock may go negative only through a sale, so a
-- negative result here is refused: fix the count first.
CREATE OR REPLACE FUNCTION adjust_stock(
  p_variant_id uuid,
  p_type text,
  p_qty int,
  p_note text,
  p_user_id text
)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_new_qty int;
  v_note    text := btrim(coalesce(p_note, ''));
BEGIN
  IF v_note = '' THEN
    RAISE EXCEPTION 'Please write a note (supplier, bill no. or reason)' USING ERRCODE = '22023';
  END IF;
  IF p_qty IS NULL OR p_qty = 0 THEN
    RAISE EXCEPTION 'Quantity cannot be zero' USING ERRCODE = '22023';
  END IF;
  IF (p_type IN ('stock_in', 'return') AND p_qty < 0)
     OR (p_type = 'damage' AND p_qty > 0) THEN
    RAISE EXCEPTION 'Quantity sign does not match the type' USING ERRCODE = '22023';
  END IF;
  IF p_type NOT IN ('stock_in', 'return', 'damage', 'adjustment') THEN
    RAISE EXCEPTION 'Unknown stock change type' USING ERRCODE = '22023';
  END IF;

  UPDATE product_variants
     SET stock_qty = stock_qty + p_qty
   WHERE id = p_variant_id
  RETURNING stock_qty INTO v_new_qty;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found' USING ERRCODE = '22023';
  END IF;
  IF v_new_qty < 0 THEN
    RAISE EXCEPTION 'Stock cannot go below zero (it would be %)', v_new_qty USING ERRCODE = '22023';
  END IF;

  INSERT INTO stock_movements (variant_id, type, qty_change, note, created_by)
  VALUES (p_variant_id, p_type, p_qty, v_note, p_user_id);

  RETURN jsonb_build_object('stock_qty', v_new_qty);
END;
$$;
