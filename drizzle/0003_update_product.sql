-- Edits a product and its variants in one call (PLAN.md 6.3, P1-04).
--   * Rows with an "id" are updated (never their SKU or stock; stock only moves via adjust_stock).
--   * Rows without an "id" are new variants: auto SKU, stock 0 (use Stock In to add stock).
--   * "is_active": false hides a variant or product from lists and billing. Nothing is deleted,
--     because bills and stock history point at variants.
-- payload = { "name", "category_id", "description", "is_active",
--             "variants": [{ "id"|null, "size", "color", "mrp", "selling_price", "cost_price",
--                            "low_stock_threshold", "is_active" }] }
CREATE OR REPLACE FUNCTION update_product(p_product_id uuid, payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v          jsonb;
  v_id       uuid;
  v_sku      text;
  v_name     text := btrim(coalesce(payload->>'name', ''));
BEGIN
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found' USING ERRCODE = '22023';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'Product name is required' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(payload->'variants') IS DISTINCT FROM 'array'
     OR jsonb_array_length(payload->'variants') = 0 THEN
    RAISE EXCEPTION 'Add at least one size or colour' USING ERRCODE = '22023';
  END IF;
  IF payload->>'category_id' IS NOT NULL AND payload->>'category_id' <> ''
     AND NOT EXISTS (SELECT 1 FROM categories WHERE id = (payload->>'category_id')::uuid) THEN
    RAISE EXCEPTION 'Category not found' USING ERRCODE = '22023';
  END IF;

  -- Two selling rows with the same size and colour are a mistake.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(payload->'variants') AS x
    WHERE coalesce((x->>'is_active')::boolean, true)
    GROUP BY lower(btrim(coalesce(x->>'size', ''))), lower(btrim(coalesce(x->>'color', '')))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Two variants have the same size and colour' USING ERRCODE = '22023';
  END IF;

  -- Every existing variant named in the payload must belong to this product.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(payload->'variants') AS x
    WHERE nullif(x->>'id', '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM product_variants pv
        WHERE pv.id = (x->>'id')::uuid AND pv.product_id = p_product_id
      )
  ) THEN
    RAISE EXCEPTION 'A size or colour does not belong to this product' USING ERRCODE = '22023';
  END IF;

  UPDATE products
     SET name        = v_name,
         category_id = nullif(payload->>'category_id', '')::uuid,
         description = nullif(btrim(coalesce(payload->>'description', '')), ''),
         is_active   = coalesce((payload->>'is_active')::boolean, is_active)
   WHERE id = p_product_id;

  FOR v IN SELECT * FROM jsonb_array_elements(payload->'variants') LOOP
    IF (v->>'selling_price') IS NULL OR (v->>'selling_price')::numeric < 0 THEN
      RAISE EXCEPTION 'Selling price is required for every size or colour' USING ERRCODE = '22023';
    END IF;

    IF nullif(v->>'id', '') IS NOT NULL THEN
      v_id := (v->>'id')::uuid;
      UPDATE product_variants
         SET size                = nullif(btrim(coalesce(v->>'size', '')), ''),
             color               = nullif(btrim(coalesce(v->>'color', '')), ''),
             mrp                 = (v->>'mrp')::numeric,
             selling_price       = (v->>'selling_price')::numeric,
             cost_price          = (v->>'cost_price')::numeric,
             low_stock_threshold = (v->>'low_stock_threshold')::int,
             is_active           = coalesce((v->>'is_active')::boolean, is_active)
       WHERE id = v_id AND product_id = p_product_id;
    ELSE
      v_sku := next_sku();
      INSERT INTO product_variants (
        product_id, size, color, sku, barcode, mrp, selling_price, cost_price,
        stock_qty, low_stock_threshold, is_active
      ) VALUES (
        p_product_id,
        nullif(btrim(coalesce(v->>'size', '')), ''),
        nullif(btrim(coalesce(v->>'color', '')), ''),
        v_sku, v_sku,
        (v->>'mrp')::numeric, (v->>'selling_price')::numeric, (v->>'cost_price')::numeric,
        0, (v->>'low_stock_threshold')::int, coalesce((v->>'is_active')::boolean, true)
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object('product_id', p_product_id);
END;
$$;
