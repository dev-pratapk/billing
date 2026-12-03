import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";

type Step = { done: boolean; title: string; text: string; href: string; action: string };

/** First steps for a new shop (owner only). Disappears after the first bill is saved. */
export function GettingStarted({ steps }: { steps: Step[] }) {
  const left = steps.filter((s) => !s.done).length;
  return (
    <section aria-label="Getting started" className="mb-6 rounded-xl border border-primary/30 bg-primary/5 p-4 md:p-5">
      <h2 className="text-lg font-semibold">Getting started</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {left === 0 ? "All set. Save your first bill below." : `${left} step${left === 1 ? "" : "s"} before the first bill. Each takes a minute.`}
      </p>
      <ol className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {steps.map((s) => (
          <li key={s.title} className="flex items-start gap-3 rounded-lg border bg-background p-3">
            {s.done ? (
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-label="Done" />
            ) : (
              <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label="Not done" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.title}</p>
              <p className="text-sm text-muted-foreground">{s.text}</p>
            </div>
            {!s.done && (
              <Link href={s.href} className="inline-flex h-10 shrink-0 items-center rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted">
                {s.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
