"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Shrinks a photo in the browser to at most 800 px, as a JPEG (phone photos are several MB). */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read the photo"))), "image/jpeg", 0.82));
}

/** Product photo: take or choose a picture, change it, remove it. */
export function ProductPhoto({ productId, imageKey }: { productId: string; imageKey: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function upload(file: File) {
    setError(null);
    if (!file.type.startsWith("image/")) return setError("Choose a photo.");
    start(async () => {
      let blob: Blob;
      try {
        blob = await shrink(file);
      } catch {
        return setError("This photo could not be read. Try another one.");
      }
      const res = await fetch(`/api/products/${productId}/photo`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
      const j = (await res.json().catch(() => ({ ok: false, error: "Upload failed. Try again." }))) as { ok: boolean; error?: string };
      if (!j.ok) return setError(j.error ?? "Upload failed. Try again.");
      toast.success("Photo saved");
      router.refresh();
    });
  }

  return (
    <section aria-label="Product photo" className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4">
      <div className="flex size-28 items-center justify-center overflow-hidden rounded-lg border bg-muted">
        {imageKey ? (
          // eslint-disable-next-line @next/next/no-img-element -- private image from our own route
          <img src={`/api/products/${productId}/photo?v=${encodeURIComponent(imageKey)}`} alt="Product photo" className="size-full object-cover" />
        ) : (
          <ImageIcon className="size-8 text-muted-foreground" aria-hidden="true" />
        )}
      </div>
      <div className="space-y-2">
        <p className="font-medium">Photo</p>
        <p className="text-sm text-muted-foreground">Helps staff find the right item. Shown in the product list and when billing.</p>
        <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Product photo file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-12 text-base" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? "Saving…" : imageKey ? "Change photo" : "Add photo"}
          </Button>
          {imageKey && (
            <Button type="button" variant="ghost" className="h-12 text-base" disabled={pending}
              onClick={() => start(async () => { await fetch(`/api/products/${productId}/photo`, { method: "DELETE" }); toast.success("Photo removed"); router.refresh(); })}>
              Remove
            </Button>
          )}
        </div>
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      </div>
    </section>
  );
}
