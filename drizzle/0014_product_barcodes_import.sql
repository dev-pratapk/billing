-- Phase 8 (docs/phase-8-plan.md): maker's barcodes and product import.

-- A typed barcode must not clash with any other item's barcode or VGR code (case-insensitive),
-- because billing finds an item by either. p_variant_id = the item being edited (allowed to keep its own).
CREATE OR REPLACE FUNCTION check_barcode_free(p_code text, p_variant_id uuid)
RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF length(p_code) > 40 OR p_code !~ '^[A-Za-z0-9._/-]+$' THEN
    RAISE EXCEPTION 'Barcode % has spaces or odd characters. Use only letters and digits.', p_code USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM product_variants
     WHERE (upper(barcode) = upper(p_code) OR upper(sku) = upper(p_code))
       AND (p_variant_id IS NULL OR id <> p_variant_id)
  ) THEN
    RAISE EXCEPTION 'Barcode % is already used by another item', p_code USING ERRCODE = '22023';
  END IF;
END;
$$;
--> statement-breakpoint
-- create_product: each variant may carry "barcode" (maker's barcode); otherwise barcode = VGR code.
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
  v_code       text;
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
    -- Maker's barcode if given, else the item's own VGR code
    v_code := coalesce(nullif(btrim(coalesce(v_variant->>'barcode', '')), ''), v_sku);
    IF v_code <> v_sku THEN
      PERFORM check_barcode_free(v_code, NULL);
    END IF;

    INSERT INTO product_variants (
      product_id, size, color, sku, barcode, mrp, selling_price, cost_price,
      stock_qty, low_stock_threshold
    ) VALUES (
      v_product_id,
      nullif(btrim(coalesce(v_variant->>'size', '')), ''),
      nullif(btrim(coalesce(v_variant->>'color', '')), ''),
      v_sku,
      v_code,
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

    v_skus := v_skus || jsonb_build_array(jsonb_build_object('variant_id', v_variant_id, 'sku', v_sku, 'barcode', v_code));
  END LOOP;

  RETURN jsonb_build_object('product_id', v_product_id, 'variants', v_skus);
END;
$$;
--> statement-breakpoint
-- update_product: "barcode" may be set or cleared (cleared = back to the VGR code).
CREATE OR REPLACE FUNCTION update_product(p_product_id uuid, payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v          jsonb;
  v_id       uuid;
  v_sku      text;
  v_code     text;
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
      SELECT sku INTO v_sku FROM product_variants WHERE id = v_id;
      v_code := coalesce(nullif(btrim(coalesce(v->>'barcode', '')), ''), v_sku);
      IF v_code <> v_sku THEN
        PERFORM check_barcode_free(v_code, v_id);
      END IF;
      UPDATE product_variants
         SET size                = nullif(btrim(coalesce(v->>'size', '')), ''),
             color               = nullif(btrim(coalesce(v->>'color', '')), ''),
             mrp                 = (v->>'mrp')::numeric,
             selling_price       = (v->>'selling_price')::numeric,
             cost_price          = (v->>'cost_price')::numeric,
             low_stock_threshold = (v->>'low_stock_threshold')::int,
             is_active           = coalesce((v->>'is_active')::boolean, is_active),
             barcode             = v_code
       WHERE id = v_id AND product_id = p_product_id;
    ELSE
      v_sku := next_sku();
      v_code := coalesce(nullif(btrim(coalesce(v->>'barcode', '')), ''), v_sku);
      IF v_code <> v_sku THEN
        PERFORM check_barcode_free(v_code, NULL);
      END IF;
      INSERT INTO product_variants (
        product_id, size, color, sku, barcode, mrp, selling_price, cost_price,
        stock_qty, low_stock_threshold, is_active
      ) VALUES (
        p_product_id,
        nullif(btrim(coalesce(v->>'size', '')), ''),
        nullif(btrim(coalesce(v->>'color', '')), ''),
        v_sku, v_code,
        (v->>'mrp')::numeric, (v->>'selling_price')::numeric, (v->>'cost_price')::numeric,
        0, (v->>'low_stock_threshold')::int, coalesce((v->>'is_active')::boolean, true)
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object('product_id', p_product_id);
END;
$$;
--> statement-breakpoint
-- Imports many products in one call (all or nothing).
-- payload = { "products": [{ "name", "category" (name, created if new), "description",
--                            "variants": [create_product variant + optional "barcode"] }] }
-- A product name that already exists is refused (the app filters those out first and lists them).
CREATE OR REPLACE FUNCTION import_products(payload jsonb, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  p        jsonb;
  v_cat    uuid;
  v_catnm  text;
  v_res    jsonb;
  v_prods  int := 0;
  v_vars   int := 0;
BEGIN
  IF jsonb_typeof(payload->'products') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'products') = 0 THEN
    RAISE EXCEPTION 'Nothing to import' USING ERRCODE = '22023';
  END IF;
  FOR p IN SELECT * FROM jsonb_array_elements(payload->'products') LOOP
    IF EXISTS (SELECT 1 FROM products WHERE lower(name) = lower(btrim(p->>'name')) AND is_active) THEN
      RAISE EXCEPTION 'A product named % already exists', btrim(p->>'name') USING ERRCODE = '22023';
    END IF;
    v_cat := NULL;
    v_catnm := nullif(btrim(coalesce(p->>'category', '')), '');
    IF v_catnm IS NOT NULL THEN
      SELECT id INTO v_cat FROM categories WHERE lower(name) = lower(v_catnm);
      IF v_cat IS NULL THEN
        INSERT INTO categories (name) VALUES (v_catnm) RETURNING id INTO v_cat;
      END IF;
    END IF;
    v_res := create_product(
      jsonb_build_object('name', p->>'name', 'category_id', v_cat, 'description', p->>'description', 'variants', p->'variants'),
      p_user_id
    );
    v_prods := v_prods + 1;
    v_vars := v_vars + jsonb_array_length(v_res->'variants');
  END LOOP;
  RETURN jsonb_build_object('products', v_prods, 'variants', v_vars);
END;
$$;
