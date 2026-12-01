"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const MAX = 500 * 1024;

/** Logo for the top of the bill: preview, upload (PNG/JPG up to 500 KB), remove. */
export function LogoForm({ logoKey }: { logoKey: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function upload(file: File) {
    setError(null);
    if (file.size > MAX) return setError("The logo is too big. Use a file under 500 KB.");
    if (!/^image\/(png|jpeg)$/.test(file.type)) return setError("Use a PNG or JPG image.");
    start(async () => {
      const res = await fetch("/api/settings/logo", { method: "POST", headers: { "content-type": file.type }, body: file });
      const json = (await res.json().catch(() => ({ ok: false, error: "Upload failed. Try again." }))) as { ok: boolean; error?: string };
      if (!json.ok) return setError(json.error ?? "Upload failed. Try again.");
      toast.success("Logo saved. New bills will show it.");
      router.refresh();
    });
  }

  function remove() {
    setError(null);
    start(async () => {
      const res = await fetch("/api/settings/logo", { method: "DELETE" });
      if (!res.ok) return setError("Could not remove the logo. Try again.");
      toast.success("Logo removed");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-40 items-center justify-center overflow-hidden rounded-lg border bg-white">
          {logoKey ? (
            // eslint-disable-next-line @next/next/no-img-element -- private image from our own route
            <img src={`/api/settings/logo?v=${encodeURIComponent(logoKey)}`} alt="Shop logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-muted-foreground">No logo</span>
          )}
        </div>
        <p className="max-w-sm text-sm text-muted-foreground">
          Shown at the top of new bills (PDF and print). PNG or JPG, up to 500 KB. A wide logo on a white background looks best.
        </p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        aria-label="Logo file"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="button" className="h-12 text-base" disabled={pending} onClick={() => input.current?.click()}>
          {pending ? "Saving…" : logoKey ? "Change logo" : "Upload logo"}
        </Button>
        {logoKey && (
          <Button type="button" variant="outline" className="h-12 text-base" disabled={pending} onClick={remove}>
            Remove logo
          </Button>
        )}
      </div>
    </div>
  );
}
