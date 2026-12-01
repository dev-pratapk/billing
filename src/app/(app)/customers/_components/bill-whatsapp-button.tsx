"use client";

import { MessageCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sendBillOnWhatsApp } from "@/lib/bill-pdf/send-whatsapp";

/** One-tap WhatsApp for a bill in the customer's bill list (PLAN 6.4). */
export function BillWhatsAppButton({
  invoiceId,
  invoiceNo,
  customerPhone,
  hasPdf,
}: {
  invoiceId: string;
  invoiceNo: string;
  customerPhone: string;
  hasPdf: boolean;
}) {
  const [busy, start] = useTransition();
  const [stored, setStored] = useState(hasPdf);
  return (
    <Button
      variant="outline"
      className="h-12 shrink-0 text-base"
      aria-label={`Send ${invoiceNo} on WhatsApp`}
      disabled={busy}
      onClick={() =>
        start(async () => {
          const r = await sendBillOnWhatsApp({ invoiceId, customerPhone, pdfStored: stored });
          if (r.ok === true) setStored(true);
          else if (r.ok === false) toast.error(r.error);
        })
      }
    >
      <MessageCircle className="size-5" />
      <span className="hidden sm:inline">WhatsApp</span>
    </Button>
  );
}
