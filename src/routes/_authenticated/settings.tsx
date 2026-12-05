import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Landmark, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { bankAccountsQuery, profileQuery } from "../../lib/accounts";
import { money } from "../../lib/money";

export const Route = createFileRoute("/_authenticated/settings")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
    ]),
  head: () => ({
    meta: [
      { title: "Settings — MoneyMate" },
      { name: "description", content: "Manage your profile, password and bank accounts." },
      { property: "og:title", content: "Settings — MoneyMate" },
      { property: "og:description", content: "Manage your profile, password and bank accounts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Settings,
});

const field = "w-full rounded-xl border border-input bg-background px-4 py-2.5 outline-hidden focus:ring-2 focus:ring-ring";
const primaryBtn = "rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-6">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Settings() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);

  // Profile
  const [name, setName] = useState(profile?.displayName ?? "");
  const saveName = useMutation({
    mutationFn: async () => {
      if (!profile) return;
      const { error } = await supabase.from("profiles").upsert({ id: profile.id, display_name: name.trim() });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: profileQuery.queryKey }),
  });

  // Password
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changePw = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
      if (error) throw error;
    },
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setPwMsg({ ok: true, text: "Password updated." });
    },
    onError: (e) => setPwMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't update password." }),
  });
  const sendReset = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(profile?.email ?? "", {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
    },
    onSuccess: () => setPwMsg({ ok: true, text: `Reset link sent to ${profile?.email}.` }),
    onError: (e) => setPwMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't send the link." }),
  });

  // Bank accounts
  const [bank, setBank] = useState("");
  const [nickname, setNickname] = useState("");
  const [type, setType] = useState<"checking" | "savings">("checking");
  const [last4, setLast4] = useState("");
  const [balance, setBalance] = useState("");
  const addAccount = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("bank_accounts").insert({
        bank_name: bank.trim(),
        nickname: nickname.trim(),
        account_type: type,
        last4,
        balance: Number(balance) || 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBank("");
      setNickname("");
      setLast4("");
      setBalance("");
      qc.invalidateQueries({ queryKey: bankAccountsQuery.queryKey });
    },
  });
  const removeAccount = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: bankAccountsQuery.queryKey }),
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-5 pb-20">
      <h1 className="text-4xl font-extrabold">Settings</h1>

      <Section title="Bank accounts">
        {accounts.length === 0 ? (
          <p className="mb-4 text-muted-foreground">No accounts yet. Add one and your Safe to Spend uses its balance.</p>
        ) : (
          <ul className="mb-5 divide-y divide-border">
            {accounts.map((a) => (
              <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 py-3">
                <Landmark className="size-5 text-primary" />
                <div className="min-w-0">
                  <p className="truncate font-medium">{a.nickname || a.bank_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {a.bank_name} · {a.account_type}
                    {a.last4 && ` · ••${a.last4}`}
                  </p>
                </div>
                <span className="font-semibold">{money(a.balance)}</span>
                <button
                  onClick={() => removeAccount.mutate(a.id)}
                  aria-label={`Remove ${a.nickname || a.bank_name}`}
                  className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addAccount.mutate();
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <input className={field} required placeholder="Bank name (e.g. Chase)" aria-label="Bank name" value={bank} onChange={(e) => setBank(e.target.value)} />
          <input className={field} placeholder="Nickname (optional)" aria-label="Nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} />
          <select className={field} aria-label="Account type" value={type} onChange={(e) => setType(e.target.value === "savings" ? "savings" : "checking")}>
            <option value="checking">Checking</option>
            <option value="savings">Savings</option>
          </select>
          <input
            className={field}
            inputMode="numeric"
            placeholder="Last 4 digits (optional)"
            aria-label="Last 4 digits"
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
          />
          <input
            className={field}
            required
            type="number"
            step="0.01"
            placeholder="Current balance ($)"
            aria-label="Current balance"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          />
          <button type="submit" disabled={addAccount.isPending} className={primaryBtn}>
            {addAccount.isPending ? "Adding…" : "Add bank account"}
          </button>
          {addAccount.error && <p className="text-sm text-destructive sm:col-span-2">Couldn't add that account. Try again.</p>}
          <p className="text-xs text-muted-foreground sm:col-span-2">
            We only keep the last 4 digits. Never enter your full account number or bank password.
          </p>
        </form>
      </Section>

      <Section title="Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveName.mutate();
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <input className={field} placeholder="Display name" aria-label="Display name" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" disabled={saveName.isPending} className={primaryBtn}>
            {saveName.isSuccess ? "Saved" : "Save"}
          </button>
        </form>
        <p className="mt-2 text-sm text-muted-foreground">Signed in as {profile?.email}</p>
      </Section>

      <Section title="Password">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPwMsg(null);
            changePw.mutate();
          }}
          className="space-y-3"
        >
          <input className={field} type="password" required placeholder="Current password" aria-label="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <input className={field} type="password" required minLength={6} placeholder="New password" aria-label="New password" value={next} onChange={(e) => setNext(e.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={changePw.isPending} className={primaryBtn}>Change password</button>
            <button type="button" onClick={() => sendReset.mutate()} disabled={sendReset.isPending} className="text-sm font-medium text-primary">
              Email me a reset link instead
            </button>
          </div>
          {pwMsg && <p className={`text-sm ${pwMsg.ok ? "text-primary" : "text-destructive"}`}>{pwMsg.text}</p>}
        </form>
      </Section>

      <button onClick={signOut} className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:bg-muted">
        Log out
      </button>
    </main>
  );
}
