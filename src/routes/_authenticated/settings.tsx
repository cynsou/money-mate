import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Landmark, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BankConnectionPanel } from "@/features/plaid";
import { bankAccountsQuery, profileQuery } from "../../lib/accounts";
import { money } from "../../lib/money";
import { useUserLedger } from "../../lib/userLedger";

export const Route = createFileRoute("/_authenticated/settings")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
      context.queryClient.ensureQueryData(savingsGoalsQuery),
      context.queryClient.ensureQueryData(budgetsQuery),
    ]),
  head: () => ({
    meta: [
      { title: "Settings — MoneyMate" },
      {
        name: "description",
        content: "Manage your checking balances, display name, and account security.",
      },
      { property: "og:title", content: "Settings — MoneyMate" },
      {
        property: "og:description",
        content: "Manage your checking balances, display name, and account security.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Settings,
});

const fieldCls =
  "min-h-11 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground transition-colors placeholder:text-muted-foreground/75";
const primaryBtnCls =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="text-xl font-bold text-foreground">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Settings() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);
  const { sandboxSynced, syncSandboxTransactions, applyPlaidTransactions } = useUserLedger(
    profile?.id,
    accounts.map((x) => x.balance),
    profile?.displayName ?? "",
  );

  const [section, setSection] = useState<SectionKey>("profile");
  const [name, setName] = useState(profile?.displayName ?? "");
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saveName = useMutation({
    mutationFn: async () => {
      if (!profile) return;
      const { error } = await supabase
        .from("profiles")
        .upsert({ id: profile.id, display_name: name.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      setNameMsg({ ok: true, text: "Display name saved." });
      qc.invalidateQueries({ queryKey: profileQuery.queryKey });
    },
    onError: (e) => {
      setNameMsg({
        ok: false,
        text: e instanceof Error ? e.message : "Couldn't save your display name. Try again.",
      });
    },
  });

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changePw = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({
        password: next,
        current_password: current,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setPwMsg({ ok: true, text: "Password updated." });
    },
    onError: (e) =>
      setPwMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't update password." }),
  });

  const sendReset = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(profile?.email ?? "", {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
    },
    onSuccess: () => setPwMsg({ ok: true, text: `Password reset link sent to ${profile?.email}.` }),
    onError: (e) =>
      setPwMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't send reset email." }),
  });

  const [bank, setBank] = useState("");
  const [nickname, setNickname] = useState("");
  const [type, setType] = useState<"checking" | "savings" | "credit">("checking");
  const [last4, setLast4] = useState("");
  const [balance, setBalance] = useState("");
  const [acctError, setAcctError] = useState<string | null>(null);

  const addAccount = useMutation({
    mutationFn: async () => {
      setAcctError(null);
      const { error } = await supabase.from("bank_accounts").insert({
        bank_name: bank.trim(),
        nickname: nickname.trim(),
        account_type: type,
        last4,
        balance: amount,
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
    onError: (e) => {
      setAcctError(e instanceof Error ? e.message : "Couldn't save that bank account. Try again.");
    },
  });

  const removeAccount = useMutation({
    mutationFn: async (id: string) => {
      setAcctError(null);
      const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: bankAccountsQuery.queryKey }),
    onError: (e) => {
      setAcctError(e instanceof Error ? e.message : "Couldn't remove that account. Try again.");
    },
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const timezoneOptions = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];

  return (
    <main id="main-content" className="mx-auto max-w-2xl space-y-6 px-5 pb-20 pt-6 sm:pt-8">
      <div>
        <h1 className="text-3xl font-extrabold text-foreground sm:text-4xl">Settings</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Connect a Plaid Sandbox bank, manage manual balances, or update your profile and password.
        </p>
      </div>

      <BankConnectionPanel
        supabase={supabase}
        userId={profile?.id}
        savedAccounts={accounts}
        onRemoveSingleAccount={(id) => removeAccount.mutate(id)}
        onTransactionsChanged={() => {
          void qc.invalidateQueries({ queryKey: bankAccountsQuery.queryKey });
        }}
        onPlaidTransactionsImported={applyPlaidTransactions}
        onFallbackSandboxSync={syncSandboxTransactions}
        sandboxSynced={sandboxSynced}
      />

      <Section
        title="Manual balance fallback (optional)"
        description="Prefer linking via Plaid above. Only add a manual balance below if testing offline without Plaid."
      >
        {accounts.length === 0 ? (
          <div className="mb-5 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            No bank balances saved yet. Your ledger is currently showing sample checking data until
            you add an account below.
          </div>
        ) : (
          <ul className="mb-5 divide-y divide-border">
            {accounts.map((a) => (
              <li
                key={a.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 py-2.5"
              >
                <Landmark className="size-5 text-primary" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {a.nickname || a.bank_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {a.bank_name} · {a.account_type === "savings" ? "Savings" : "Checking"}
                    {a.last4 && ` · ••${a.last4}`}
                  </p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {money(a.balance)}
                </span>
                <button
                  type="button"
                  disabled={removeAccount.isPending}
                  onClick={() => removeAccount.mutate(a.id)}
                  aria-label={`Remove ${a.nickname || a.bank_name}`}
                  className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-destructive disabled:opacity-50"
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
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label
              htmlFor="acct-bank-name"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Bank or credit union
            </label>
            <input
              id="acct-bank-name"
              className={fieldCls}
              required
              placeholder="e.g. Chase"
              value={bank}
              onChange={(e) => setBank(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="acct-nickname"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Nickname (optional)
            </label>
            <input
              id="acct-nickname"
              className={fieldCls}
              placeholder="e.g. Campus Checking"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="acct-type"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Account type
            </label>
            <select
              id="acct-type"
              className={fieldCls}
              value={type}
              onChange={(e) => setType(e.target.value === "savings" ? "savings" : "checking")}
            >
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="acct-last4"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Last 4 digits (optional)
            </label>
            <input
              id="acct-last4"
              className={fieldCls}
              inputMode="numeric"
              placeholder="1234"
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
          </div>

          <div>
            <label
              htmlFor="acct-balance"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Current balance ($)
            </label>
            <input
              id="acct-balance"
              className={fieldCls}
              required
              type="number"
              step="0.01"
              placeholder="550.00"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={addAccount.isPending}
              className={`${primaryBtnCls} w-full`}
            >
              {addAccount.isPending ? "Saving balance…" : "Add bank balance"}
            </button>
          </div>

          {acctError && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-status-risk-subtle p-3.5 text-sm font-medium text-status-risk-subtle-foreground sm:col-span-2"
            >
              {acctError}
            </div>
          )}
        </form>
      </Section>
      )}

      {section === "profile" && (
      <>
      <Section title="Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setNameMsg(null);
            saveName.mutate();
          }}
          className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
        >
          <div>
            <label
              htmlFor="profile-display-name"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Display name
            </label>
            <input
              id="profile-display-name"
              className={fieldCls}
              placeholder="e.g. Jordan"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameMsg) setNameMsg(null);
              }}
            />
          </div>
          <button type="submit" disabled={saveName.isPending} className={primaryBtnCls}>
            {saveName.isPending ? "Saving…" : "Save display name"}
          </button>
        </form>

        {nameMsg && (
          <p
            role={nameMsg.ok ? "status" : "alert"}
            className={`mt-3 text-sm font-medium ${nameMsg.ok ? "text-primary" : "text-destructive"}`}
          >
            {nameMsg.text}
          </p>
        )}

        <p className="mt-3 text-xs text-muted-foreground">
          Signed in as <strong className="font-medium text-foreground">{profile?.email}</strong>
        </p>
      </Section>
      </>
      )}

      {section === "goals" && (
        <Section title="Savings Goals">
          <SavingsGoalsSettings currency={profile?.currency ?? "USD"} />
        </Section>
      )}

      {section === "password" && (
      <Section title="Password">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPwMsg(null);
            changePw.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="settings-current-pw"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              Current password
            </label>
            <input
              id="settings-current-pw"
              className={fieldCls}
              type="password"
              required
              autoComplete="current-password"
              placeholder="Enter current password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="settings-new-pw"
              className="mb-1.5 block text-xs font-semibold text-foreground"
            >
              New password (6+ characters)
            </label>
            <input
              id="settings-new-pw"
              className={fieldCls}
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Enter new password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={changePw.isPending} className={primaryBtnCls}>
              {changePw.isPending ? "Updating…" : "Update password"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPwMsg(null);
                sendReset.mutate();
              }}
              disabled={sendReset.isPending}
              className="inline-flex min-h-11 items-center rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
            >
              {sendReset.isPending ? "Sending link…" : "Email password reset link"}
            </button>
          </div>

          {pwMsg && (
            <div
              role={pwMsg.ok ? "status" : "alert"}
              className={`rounded-xl border p-3.5 text-sm font-medium ${
                pwMsg.ok
                  ? "border-border bg-status-safe-subtle text-status-safe-subtle-foreground"
                  : "border-destructive/30 bg-status-risk-subtle text-status-risk-subtle-foreground"
              }`}
            >
              {pwMsg.text}
            </div>
          )}
        </form>
      </Section>
      )}

      {section === "budgets" && (
        <Section title="Budgets">
          <BudgetsSettings currency={profile?.currency ?? "USD"} />
        </Section>
      )}

      <div className="pt-2">
        <button
          type="button"
          onClick={signOut}
          className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
        >
          Log out of MoneyMate
        </button>
      </div>
    </main>
  );
}
