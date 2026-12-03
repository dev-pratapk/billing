"use client";

import { useState } from "react";
import { CalendarDays, X } from "lucide-react";
import dynamic from "next/dynamic";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** "2026-12-03" ↔ a local Date (no time zone shift). */
// The calendar (react-day-picker + date-fns) loads in the browser only, when first opened: it must
// not land in the Worker bundle (CLAUDE.md, 3 MB limit).
const Calendar = dynamic(() => import("@/components/ui/calendar").then((m) => m.Calendar), {
  ssr: false,
  loading: () => <div className="size-72 animate-pulse rounded-lg bg-muted" />,
});

const toDate = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : undefined;
};
const toValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const show = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });

type Props = {
  /** Form field name: the value is sent as YYYY-MM-DD, like a date input. */
  name?: string;
  /** id of the form the value belongs to, when the picker sits outside it. */
  form?: string;
  label: string;
  defaultValue?: string;
  value?: string;
  onChange?: (v: string) => void;
  /** Latest day that can be picked (YYYY-MM-DD). */
  max?: string;
  placeholder?: string;
  required?: boolean;
  clearable?: boolean;
  className?: string;
  id?: string;
};

/**
 * Date picker that always shows the date the Indian way ("03 Dec 2026"). The browser's own date box
 * follows the computer's language and showed mm/dd/yyyy on most laptops.
 */
export function DateField({ name, form, label, defaultValue, value, onChange, max, placeholder = "Pick a date", required, clearable, className, id }: Props) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const current = value ?? own;
  const [open, setOpen] = useState(false);
  const set = (v: string) => {
    if (value === undefined) setOwn(v);
    onChange?.(v);
  };
  const date = current ? toDate(current) : undefined;
  const maxDate = max ? toDate(max) : undefined;

  return (
    <div className={cn("relative", className)}>
      {name && <input type="hidden" name={name} form={form} value={current} />}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          aria-label={label}
          aria-required={required}
          className="flex h-12 w-full items-center gap-2 rounded-lg border bg-background px-3 text-left text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <CalendarDays className="size-5 shrink-0 text-muted-foreground" />
          <span className={cn("truncate", !date && "text-muted-foreground")} data-testid="date-value">
            {date ? show.format(date) : placeholder}
          </span>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-1" align="start">
          <Calendar
            mode="single"
            selected={date}
            defaultMonth={date ?? maxDate}
            weekStartsOn={1}
            disabled={maxDate ? { after: maxDate } : undefined}
            onSelect={(d) => {
              if (d) set(toValue(d));
              setOpen(false);
            }}
            className="[--cell-size:--spacing(10)]"
          />
        </PopoverContent>
      </Popover>
      {clearable && current && (
        <button type="button" aria-label={`Clear ${label}`} onClick={() => set("")} className="absolute top-1/2 right-1 -translate-y-1/2 rounded-md p-2.5 text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
