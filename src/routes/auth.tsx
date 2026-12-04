import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "../components/GoogleIcon";

type Mode = "signin" | "signup" | "forgot";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { mode?: Mode } => {
    const m = s["mode"];
    return m === "signup" || m === "forgot" ? { mode: m } : {};
  },
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "Log in — MoneyMate" },
      { name: "description", content: "Log in or create your MoneyMate account." },
      { property: "og:title", content: "Log in — MoneyMate" },
      { property: "og:description", content: "Log in or create your MoneyMate account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

const input = "w-full rounded-xl border border-input bg-card px-4 py-3 outline-hidden focus:ring-2 focus:ring-ring";

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(search.mode ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/dashboard", replace: true });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + "/dashboard", data: { display_name: name } },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/dashboard", replace: true });
        else setNotice("Check your email to confirm your account, then log in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setNotice("If that email has an account, a reset link is on its way.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function social(provider: "google" | "lovable") {
    setError(null);
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) {
      setError("Couldn't sign you in. Try again.");
      return;
    }
    if (result.redirected) return;
    navigate({ to: "/dashboard", replace: true });
  }

  const title = mode === "signin" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password";

  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <div className="rounded-[2rem] border border-border bg-card p-8">
        <h1 className="text-3xl font-extrabold">{title}</h1>

        {mode !== "forgot" && (
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => social("google")}
              className="flex w-full items-center justify-center gap-[10px] rounded-xl border border-[#747775] bg-white px-3 py-3 text-sm font-medium text-[#1F1F1F]"
            >
              <GoogleIcon />
              Continue with Google
            </button>
            <Button type="button" variant="outline" onClick={() => social("lovable")} className="h-auto w-full rounded-xl py-3">
              <LovableMark className="size-[18px]" />
              Continue with Lovable
            </Button>
            <div className="flex items-center gap-3 py-1 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> or with email <span className="h-px flex-1 bg-border" />
            </div>
          </div>
        )}

        <form onSubmit={submit} className="mt-4 space-y-3">
          {mode === "signup" && (
            <input className={input} placeholder="Your first name" aria-label="Display name" value={name} onChange={(e) => setName(e.target.value)} />
          )}
          <input className={input} type="email" required placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {mode !== "forgot" && (
            <input className={input} type="password" required minLength={6} placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {notice && <p className="rounded-xl bg-secondary p-3 text-sm text-secondary-foreground">{notice}</p>}
          <button type="submit" disabled={busy} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60">
            {busy ? "One sec…" : mode === "signin" ? "Log in" : mode === "signup" ? "Sign up" : "Send reset link"}
          </button>
        </form>

        <div className="mt-5 space-y-1 text-center text-sm">
          {mode === "signin" && (
            <>
              <button className="text-muted-foreground hover:text-foreground" onClick={() => setMode("forgot")}>Forgot password?</button>
              <p>
                New here? <button className="font-semibold text-primary" onClick={() => setMode("signup")}>Create an account</button>
              </p>
            </>
          )}
          {mode !== "signin" && (
            <p>
              Already have an account? <button className="font-semibold text-primary" onClick={() => setMode("signin")}>Log in</button>
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
