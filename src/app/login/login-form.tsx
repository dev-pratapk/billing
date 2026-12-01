"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
      rememberMe: true,
    });
    if (error) {
      setPending(false);
      setError(error.status === 401 ? "Wrong email or password." : (error.message ?? "Login failed."));
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={onSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email" className="text-base">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="username" required className="h-12 text-base" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password" className="text-base">Password</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-12 text-base" />
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">{error}</p>
          )}
          <Button type="submit" disabled={pending} className="w-full h-12 text-base">
            {pending ? "Logging in…" : "Log in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Forgot your password? Ask the owner to set a new one (Settings → Staff logins).
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
