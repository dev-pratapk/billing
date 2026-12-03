"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resetNegativeStock } from "../actions";

/** "Set all to 0": for items that went below zero because stock was not entered before selling. */
export function ResetNegative({ count }: { count: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="h-12 px-4 text-base"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`Set the ${count} item${count === 1 ? "" : "s"} below zero back to 0? Count the real stock later with Stock count.`)) return;
        start(async () => {
          const r = await resetNegativeStock();
          if (!r.ok) return void toast.error(r.error);
          toast.success(`${r.changed} item${r.changed === 1 ? "" : "s"} set to 0`);
          router.refresh();
        });
      }}
    >
      {pending ? "Working…" : "Set all to 0"}
    </Button>
  );
}
