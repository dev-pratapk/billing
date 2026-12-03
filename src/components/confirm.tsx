"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red button: for things that can't be undone (cancel a bill, delete). */
  destructive?: boolean;
};

const Ctx = createContext<((o: ConfirmOptions) => Promise<boolean>) | null>(null);

/** In-app "Are you sure?" box instead of the browser's confirm(). `await confirm({...})` → true / false. */
export function useConfirm() {
  const fn = useContext(Ctx);
  // Pages outside the app layout (the offline bill screen) fall back to the browser's box
  return fn ?? ((o: ConfirmOptions) => Promise.resolve(window.confirm(o.description ? `${o.title}\n${o.description}` : o.title)));
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false);
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };

  return (
    <Ctx.Provider value={confirm}>
      {children}
      <AlertDialog open={opts !== null} onOpenChange={(open) => !open && close(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg">{opts?.title}</AlertDialogTitle>
            {opts?.description && <AlertDialogDescription className="text-base">{opts.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="xl">{opts?.cancelLabel ?? "No, go back"}</AlertDialogCancel>
            <Button
              size="xl"
              variant={opts?.destructive ? "destructive" : "default"}
              className={opts?.destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              onClick={() => close(true)}
              autoFocus
            >
              {opts?.confirmLabel ?? "Yes"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Ctx.Provider>
  );
}
