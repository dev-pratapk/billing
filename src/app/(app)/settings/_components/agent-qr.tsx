"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

/** The WhatsApp link code as a QR to scan from the shop phone (WhatsApp → Linked devices). */
export function AgentQr({ text }: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void QRCode.toCanvas(ref.current, text, { width: 260, margin: 2 });
  }, [text]);
  return <canvas ref={ref} role="img" aria-label="WhatsApp link QR code" className="rounded-lg border bg-white" />;
}
