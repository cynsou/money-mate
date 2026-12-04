import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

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

function ResetPassword() {
  const navigate = useNavigate();
  const isRecovery = window.location.hash.includes("type=recovery") || window.location.search.includes("code=");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError("Passwords don't match.");
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    navigate({ to: "/dashboard", replace: true });
  }

  const cls = "w-full rounded-xl border border-input bg-card px-4 py-3 outline-hidden focus:ring-2 focus:ring-ring";
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <div className="rounded-[2rem] border border-border bg-card p-8">
        <h1 className="text-3xl font-extrabold">Choose a new password</h1>
        {!isRecovery && (
          <p className="mt-3 text-sm text-muted-foreground">Open this page from the reset link in your email.</p>
        )}
        <form onSubmit={submit} className="mt-6 space-y-3">
          <input className={cls} type="password" required minLength={6} placeholder="New password" aria-label="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <input className={cls} type="password" required minLength={6} placeholder="Confirm new password" aria-label="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button type="submit" disabled={busy} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60">
            {busy ? "Saving…" : "Save new password"}
          </button>
        </form>
      </div>
    </main>
  );
}
