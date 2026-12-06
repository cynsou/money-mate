import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PasswordInput } from "../components/PasswordInput";
import { passwordIsValid } from "../lib/password";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Choose a new password — MoneyMate" },
      { name: "description", content: "Set a new password for your MoneyMate account." },
      { property: "og:title", content: "Choose a new password — MoneyMate" },
      { property: "og:description", content: "Set a new password for your MoneyMate account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

const inputCls =
  "min-h-11 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground transition-colors placeholder:text-muted-foreground/75";

function ResetPassword() {
  const navigate = useNavigate();
  const isRecovery =
    typeof window !== "undefined" &&
    (window.location.hash.includes("type=recovery") || window.location.search.includes("code="));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Both password fields must match before saving.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    navigate({ to: "/dashboard", replace: true });
  }

  return (
    <main id="main-content" className="mx-auto max-w-md px-5 py-10 sm:py-14">
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h1 className="text-3xl font-extrabold text-foreground">Choose a new password</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          Use at least 6 characters so you can get back into your ledger.
        </p>

        {!isRecovery && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-border bg-status-caution-subtle p-3.5 text-sm text-status-caution-subtle-foreground"
          >
            <p className="font-medium">No active recovery token detected in this URL.</p>
            <p className="mt-1 text-xs">
              Open this page directly from the link in your reset email, or{" "}
              <Link
                to="/auth"
                search={{ mode: "forgot" }}
                className="font-semibold underline underline-offset-2"
              >
                request a fresh reset link
              </Link>
              .
            </p>
          </div>
        )}

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="reset-new-password"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              New password
            </label>
            <input
              id="reset-new-password"
              className={inputCls}
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="reset-confirm-password"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Confirm new password
            </label>
            <input
              id="reset-confirm-password"
              className={inputCls}
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Re-enter new password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-status-risk-subtle p-3.5 text-sm font-medium text-status-risk-subtle-foreground"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "Saving new password…" : "Save new password"}
          </button>
        </form>
      </div>
    </main>
  );
}
