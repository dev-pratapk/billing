"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

/** Change your own password. Other devices are logged out; this one stays logged in. */
export function PasswordForm() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ current: "", next: "", again: "" });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (f.next.length < 8) return setError("New password: at least 8 characters.");
    if (f.next !== f.again) return setError("The two new passwords are not the same.");
    start(async () => {
      const { error: err } = await authClient.changePassword({ currentPassword: f.current, newPassword: f.next, revokeOtherSessions: true });
      if (err) return setError(err.status === 400 || err.status === 401 ? "The current password is wrong." : "Could not change the password. Try again.");
      toast.success("Password changed. Other devices are logged out.");
      setF({ current: "", next: "", again: "" });
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border bg-card p-4">
      <div className="space-y-1.5">
        <Label htmlFor="pw-current" className="text-base">Current password</Label>
        <Input id="pw-current" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} className="h-12 text-base" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pw-next" className="text-base">New password</Label>
        <Input id="pw-next" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} className="h-12 text-base" required placeholder="At least 8 characters" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pw-again" className="text-base">New password again</Label>
        <Input id="pw-again" type="password" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} className="h-12 text-base" required />
      </div>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}
      <Button type="submit" className="h-12 text-base sm:px-8" disabled={pending}>{pending ? "Saving…" : "Change password"}</Button>
    </form>
  );
}
