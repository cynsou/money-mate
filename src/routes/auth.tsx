import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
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
      { name: "description", content: "Log in or create your MoneyMate student ledger account." },
      { property: "og:title", content: "Log in — MoneyMate" },
      {
        property: "og:description",
        content: "Log in or create your MoneyMate student ledger account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

const inputCls =
  "min-h-11 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground transition-colors placeholder:text-muted-foreground/75";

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

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  }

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
          options: {
            emailRedirectTo: window.location.origin + "/dashboard",
            data: { display_name: name.trim() },
          },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/dashboard", replace: true });
        else setNotice("Check your inbox to confirm your email address, then log in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setNotice("If an account matches that email, a password reset link is on its way.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't complete your request. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function social(provider: "google" | "lovable") {
    setError(null);
    setNotice(null);
    const result = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: window.location.origin,
    });
    if (result.error) {
      setError(
        `Couldn't sign in with ${provider === "google" ? "Google" : "Lovable"}. Try again or use email below.`,
      );
      return;
    }
    if (result.redirected) return;
    navigate({ to: "/dashboard", replace: true });
  }

  const title =
    mode === "signin"
      ? "Log in to MoneyMate"
      : mode === "signup"
        ? "Create your student account"
        : "Reset your password";

  const subtitle =
    mode === "signin"
      ? "Open your Safe to Spend ledger and upcoming bills."
      : mode === "signup"
        ? "Start with a sample campus ledger or add your checking balance in seconds."
        : "Enter your account email and we'll send a link to choose a new password.";

  return (
    <main id="main-content" className="mx-auto max-w-md px-5 py-10 sm:py-14">
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h1 className="text-3xl font-extrabold text-foreground">{title}</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>

        {mode !== "forgot" && (
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => social("google")}
              className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
            >
              <GoogleIcon />
              Continue with Google
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => social("lovable")}
              className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
            >
              <LovableMark className="size-[18px]" />
              Continue with Lovable
            </button>
            <div className="flex items-center gap-3 py-1.5 text-xs font-medium text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span>or use email</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          </div>
        )}

        <form onSubmit={submit} className="mt-4 space-y-4">
          {mode === "signup" && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                First name
              </label>
              <input
                id="auth-display-name"
                className={inputCls}
                placeholder="e.g. Jordan"
                autoComplete="given-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Email address
            </label>
            <input
              id="auth-email"
              className={inputCls}
              type="email"
              required
              autoComplete="email"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {mode !== "forgot" && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="auth-password" className="text-sm font-medium text-foreground">
                  Password
                </label>
                <span className="text-xs text-muted-foreground">6+ characters</span>
              </div>
              <input
                id="auth-password"
                className={inputCls}
                type="password"
                required
                minLength={6}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-status-risk-subtle p-3.5 text-sm text-status-risk-subtle-foreground"
            >
              <p className="font-medium">{error}</p>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold underline underline-offset-2"
                >
                  Reset forgotten password instead
                </button>
              )}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-xl border border-border bg-secondary p-3.5 text-sm font-medium text-secondary-foreground"
            >
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy
              ? "Checking credentials…"
              : mode === "signin"
                ? "Log in to ledger"
                : mode === "signup"
                  ? "Create student account"
                  : "Email password reset link"}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-1 border-t border-border pt-4 text-sm">
          {mode === "signin" && (
            <>
              <button
                type="button"
                className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-muted-foreground hover:text-foreground"
                onClick={() => switchMode("forgot")}
              >
                Forgot your password?
              </button>
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-1 px-3 text-sm text-muted-foreground hover:text-foreground"
                onClick={() => switchMode("signup")}
              >
                New to MoneyMate?{" "}
                <span className="font-semibold text-primary">Create an account</span>
              </button>
            </>
          )}
          {mode !== "signin" && (
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1 px-3 text-sm text-muted-foreground hover:text-foreground"
              onClick={() => switchMode("signin")}
            >
              Already have an account? <span className="font-semibold text-primary">Log in</span>
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
