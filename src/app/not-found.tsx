import Link from "next/link";

/** Any unknown address outside the app pages. */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="max-w-md space-y-4 rounded-xl border bg-card p-6 text-center">
        <p className="text-lg font-semibold text-primary">VGR Boutique</p>
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="text-base text-muted-foreground">This address does not exist.</p>
        <Link href="/" className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-6 text-base text-primary-foreground">
          Go to the app
        </Link>
      </div>
    </main>
  );
}
