-- Shops still on the first standard WhatsApp message get the new one (it is the default when empty).
-- A message the owner changed is left as it is.
UPDATE settings SET whatsapp_template = NULL
 WHERE whatsapp_template = $msg$Hi {name}, thank you for shopping at VGR Boutique!
Bill No: {invoice_no} | Amount: ₹{grand_total}
View your bill: {bill_link}$msg$;
