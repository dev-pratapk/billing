"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Monitor, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { desktopApp, type PrintSize, type VgrDesktop } from "@/lib/desktop";

const SIZES: { size: PrintSize; label: string; hint: string }[] = [
  { size: "thermal80", label: "80 mm receipt printer", hint: "Small bill roll at the counter" },
  { size: "a4", label: "A4 printer", hint: "Full page bill" },
];

type State = Awaited<ReturnType<VgrDesktop["printers"]>>;

const noSubscribe = () => () => {};

/**
 * Printing help on Settings → Print & WhatsApp. In the desktop app (ADR 0024): pick the printer for each
 * bill size once, with a test print. In a browser: how to drop the print window.
 */
export function PrintingSetup() {
  // null on the server and in a browser; the desktop app's calls inside the desktop app
  const desk = useSyncExternalStore(noSubscribe, desktopApp, () => null);
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState<PrintSize | null>(null);

  useEffect(() => {
    if (desk) void desk.printers().then(setState);
  }, [desk]);

  if (!desk) return <BrowserPrintingHelp />;

  const choose = async (size: PrintSize, name: string) => {
    await desk.setPrinter(size, name || null);
    setState(await desk.printers());
  };
  const test = async (size: PrintSize) => {
    setBusy(size);
    const err = await desk.testPrint(size).catch((e: unknown) => String(e));
    setBusy(null);
    if (err) toast.error(err);
    else toast.success("Test page sent to the printer.");
  };

  return (
    <section aria-label="This laptop's printers" className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <Monitor className="mt-0.5 size-6 shrink-0 text-primary" />
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold">This laptop&apos;s printers</h3>
          <p className="text-sm text-muted-foreground">
            Bills print straight away, with no print window. Choose once; this laptop remembers. If a size has no
            printer, the print window opens as before.
          </p>
        </div>
      </div>
      {!state ? (
        <p className="text-sm text-muted-foreground">Looking for printers…</p>
      ) : (
        <div className="space-y-4">
          {state.list.length === 0 && (
            <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              No printers found. Switch the printer on, check its cable, then open this page again.
            </p>
          )}
          {SIZES.map(({ size, label, hint }) => {
            const chosen = state.chosen[size];
            const missing = chosen && !state.list.some((p) => p.name === chosen);
            return (
              <div key={size} className="space-y-2">
                <Label htmlFor={`printer-${size}`} className="text-base">
                  {label}
                </Label>
                <p className="text-sm text-muted-foreground">{hint}</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <NativeSelect id={`printer-${size}`} value={chosen ?? ""} onChange={(e) => void choose(size, e.target.value)}>
                    <NativeSelectOption value="">Not set: show the print window</NativeSelectOption>
                    {missing && <NativeSelectOption value={chosen}>{chosen} (not found)</NativeSelectOption>}
                    {state.list.map((p) => (
                      <NativeSelectOption key={p.name} value={p.name}>
                        {p.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <Button type="button" variant="outline" size="xl" className="shrink-0" disabled={!chosen || busy !== null} onClick={() => void test(size)}>
                    <Printer />
                    {busy === size ? "Printing…" : "Test print"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** In Chrome: how to drop the print window (ADR 0019), or use the desktop app. */
function BrowserPrintingHelp() {
  return (
    <section aria-label="Printing" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <Printer className="mt-0.5 size-6 shrink-0 text-primary" />
        <div className="min-w-0 space-y-2">
          <h3 className="text-base font-semibold">Printing</h3>
          <p className="text-sm text-muted-foreground">
            With &quot;Print bill&quot; ticked, the bill prints on this laptop right after Save. Easiest: use the VGR
            Boutique desktop app on the counter laptop and choose the printers here. In Chrome, to print with no print
            window:
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Set the bill printer as the default printer in Windows.</li>
            <li>Right-click the Chrome shortcut → Properties. At the end of Target add a space and <code className="rounded bg-muted px-1">--kiosk-printing</code>, then OK.</li>
            <li>Close every Chrome window and open Chrome from that shortcut.</li>
          </ol>
          <p className="text-sm text-muted-foreground">Bills made on a phone don&apos;t print at the counter; print them from the bill page.</p>
        </div>
      </div>
    </section>
  );
}
