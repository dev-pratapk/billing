-- A bill that has any return can no longer be cancelled (ADR 0008).
-- Cancelling puts every sold item back in stock and treats the whole bill as unpaid. After a return,
-- part of that stock is already back and part of the money already refunded, so a cancel would count
-- both twice. Staff record a return for the remaining items instead.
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
  IF EXISTS (SELECT 1 FROM returns WHERE invoice_id = p_invoice_id) THEN
    RAISE EXCEPTION 'This bill has returns, so it cannot be cancelled. Record a return for the other items instead.'
      USING ERRCODE = '22023';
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
