import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Login" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="min-h-dvh flex items-center justify-center p-4 bg-muted/30">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-3xl font-semibold text-primary">VGR Boutique</h1>
          <p className="mt-1 text-muted-foreground">Billing & Stock</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
