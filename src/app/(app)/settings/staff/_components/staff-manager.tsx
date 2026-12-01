"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addStaff, setStaffActive, setStaffPassword } from "../actions";

type U = { id: string; name: string; email: string; role: string; active: boolean };

export function StaffManager({ meId, users }: { meId: string; users: U[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [newPw, setNewPw] = useState("");

  function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await addStaff(form);
      if (!r.ok) return setError(r.error);
      toast.success(`${form.name} can now log in with ${form.email}`);
      setForm({ name: "", email: "", password: "" });
      router.refresh();
    });
  }

  function toggle(u: U) {
    setError(null);
    start(async () => {
      const r = await setStaffActive(u.id, !u.active);
      if (!r.ok) return setError(r.error);
      toast.success(u.active ? `${u.name} can no longer log in` : `${u.name} can log in again`);
      router.refresh();
    });
  }

  function savePassword(u: U) {
    setError(null);
    start(async () => {
      const r = await setStaffPassword(u.id, newPw);
      if (!r.ok) return setError(r.error);
      toast.success(`New password set for ${u.name}. They are logged out everywhere.`);
      setResetFor(null);
      setNewPw("");
    });
  }

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}

      <ul className="divide-y rounded-xl border bg-card" aria-label="Logins">
        {users.map((u) => (
          <li key={u.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {u.name}
                  <Badge variant={u.role === "owner" ? "default" : "secondary"}>{u.role === "owner" ? "OWNER" : "STAFF"}</Badge>
                  {!u.active && <Badge variant="destructive">OFF</Badge>}
                  {u.id === meId && <span className="text-sm text-muted-foreground">(you)</span>}
                </p>
                <p className="truncate text-sm text-muted-foreground">{u.email}</p>
              </div>
              {u.id !== meId && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="h-12 text-base" disabled={pending} onClick={() => { setResetFor(resetFor === u.id ? null : u.id); setNewPw(""); }}>
                    New password
                  </Button>
                  <Button variant={u.active ? "destructive" : "outline"} className="h-12 text-base" disabled={pending} onClick={() => toggle(u)}>
                    {u.active ? "Turn off login" : "Turn on login"}
                  </Button>
                </div>
              )}
            </div>
            {resetFor === u.id && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input aria-label={`New password for ${u.name}`} type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" className="h-12 text-base sm:flex-1" autoComplete="new-password" />
                <Button className="h-12 text-base" disabled={pending} onClick={() => savePassword(u)}>Save password</Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="space-y-4 rounded-xl border bg-card p-4" aria-label="Add a staff login">
        <h2 className="text-lg font-semibold">Add a staff login</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="st-name" className="text-base">Name</Label>
            <Input id="st-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-12 text-base" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-email" className="text-base">Email</Label>
            <Input id="st-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-12 text-base" required autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-pw" className="text-base">Password</Label>
            <Input id="st-pw" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="h-12 text-base" required autoComplete="new-password" placeholder="At least 8 characters" />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">Staff can bill, look up bills and customers, and manage products and stock. They can&apos;t open Settings or the Dashboard, cancel bills, or export data. Refunds depend on the Returns setting.</p>
        <Button type="submit" className="h-12 text-base sm:px-8" disabled={pending}>{pending ? "Saving…" : "Add staff login"}</Button>
      </form>
    </div>
  );
}
