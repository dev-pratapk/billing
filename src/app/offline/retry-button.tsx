"use client";
import { Button } from "@/components/ui/button";

export function RetryButton() {
  return (
    <Button className="mt-6 h-12 px-8 text-base" onClick={() => location.reload()}>
      Try again
    </Button>
  );
}
