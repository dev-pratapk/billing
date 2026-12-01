"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Button } from "@/components/ui/button";

const NO_CAMERA = "This browser cannot use the camera here. Open the app over https, or type the code.";

/**
 * Phone camera barcode reader (PLAN.md section 2). Needs HTTPS on a phone, and the user's permission.
 * Reads one code, then closes. Hardware scanners keep working through the scan box.
 */
export function CameraScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  const [message, setMessage] = useState(() =>
    typeof navigator !== "undefined" && navigator.mediaDevices && "getUserMedia" in navigator.mediaDevices
      ? "Point the camera at the barcode."
      : NO_CAMERA,
  );

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!navigator.mediaDevices || !("getUserMedia" in navigator.mediaDevices) || !videoRef.current) return;
    let controls: IScannerControls | undefined;
    let done = false;
    const reader = new BrowserMultiFormatReader();
    reader
      .decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (done || !result) return;
        done = true;
        onCodeRef.current(result.getText());
      })
      .then((c) => {
        controls = c;
        if (done) c.stop();
      })
      .catch(() => setMessage("Camera not allowed. Allow the camera in the browser settings, or type the code."));
    return () => {
      done = true;
      controls?.stop();
    };
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label="Camera scanner" className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4 text-white">
      <div className="mx-auto w-full max-w-md flex-1 space-y-3">
        <video ref={videoRef} className="aspect-[4/3] w-full rounded-lg bg-black object-cover" muted playsInline />
        <p className="text-center text-base" role="status">{message}</p>
      </div>
      <div className="mx-auto w-full max-w-md pt-3">
        <Button type="button" variant="outline" className="h-14 w-full text-base" onClick={onClose}>
          Close camera
        </Button>
      </div>
    </div>
  );
}
