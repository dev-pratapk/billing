"use client";

import dynamic from "next/dynamic";

/** The WhatsApp button makes the PDF in the browser; loaded there only (keeps jspdf out of the Worker). */
export const BillWhatsAppButton = dynamic(() => import("./bill-whatsapp-button").then((m) => m.BillWhatsAppButton), {
  ssr: false,
  loading: () => <div className="h-12 w-12 shrink-0 rounded-lg border bg-muted sm:w-32" aria-hidden="true" />,
});
