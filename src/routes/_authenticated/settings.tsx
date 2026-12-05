import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Landmark, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { bankAccountsQuery, profileQuery, savingsGoalsQuery, budgetsQuery } from "../../lib/accounts";
import { BudgetsSettings } from "@/components/BudgetsSettings";
import { SavingsGoalsSettings } from "@/components/SavingsGoalsSettings";
import { amountInput, money } from "../../lib/money";
import { PasswordInput } from "../../components/PasswordInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { passwordIsValid } from "../../lib/password";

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
      { name: "description", content: "Manage your profile, bank accounts, savings goals, budgets, and password." },
      { property: "og:title", content: "Settings — MoneyMate" },
      { property: "og:description", content: "Manage your profile, bank accounts, savings goals, budgets, and password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Settings,
});

const field = "w-full rounded-xl border border-input bg-background px-4 py-2.5 outline-hidden focus:ring-2 focus:ring-ring";
const primaryBtn = "rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60";
const secondaryBtn = "rounded-full border border-border px-4 py-2 text-sm font-semibold hover:bg-muted";

/** Keeps an editing field at two decimal digits, e.g. 0.9 becomes 0.90. */
function normalizeAmount(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "" || !Number.isFinite(Number(trimmed))) return value;
  return amountInput(Number(trimmed));
}

const CURRENCIES = [
  ["USD", "US dollar (USD)"],
  ["CAD", "Canadian dollar (CAD)"],
  ["EUR", "Euro (EUR)"],
  ["GBP", "British pound (GBP)"],
  ["AUD", "Australian dollar (AUD)"],
  ["JPY", "Japanese yen (JPY)"],
  ["INR", "Indian rupee (INR)"],
  ["MXN", "Mexican peso (MXN)"],
] as const;

const TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Australia/Sydney",
];

type SectionKey = "profile" | "accounts" | "goals" | "budgets" | "password";

const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "profile", label: "Profile" },
  { key: "accounts", label: "Bank Accounts" },
  { key: "goals", label: "Savings Goals" },
  { key: "budgets", label: "Budgets" },
  { key: "password", label: "Password" },
];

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

  const [section, setSection] = useState<SectionKey>("profile");
  const [name, setName] = useState(profile?.displayName ?? "");
  const [phone, setPhone] = useState(profile?.phoneNumber ?? "");
  const [currency, setCurrency] = useState(profile?.currency ?? "USD");
  const [timezone, setTimezone] = useState(profile?.timezone ?? "America/New_York");
  const [safetyBuffer, setSafetyBuffer] = useState(amountInput(profile?.safetyBuffer ?? 50));
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const saveProfile = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error("Profile not found.");
      const cleanPhone = phone.trim();
      const buffer = Number(safetyBuffer);
      if (name.trim().length > 100) throw new Error("Display name must be 100 characters or fewer.");
      if (cleanPhone && !/^[+0-9().\-\s]{1,30}$/.test(cleanPhone)) throw new Error("Enter a valid phone number.");
      if (!Number.isFinite(buffer) || buffer < 0 || buffer > 1000000) throw new Error("Safety buffer must be between 0 and 1,000,000.");
      const { error } = await supabase.from("profiles").upsert({
        id: profile.id,
        display_name: name.trim(),
        phone_number: cleanPhone || null,
        currency,
        timezone,
        safety_buffer: buffer,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setProfileMsg({ ok: true, text: "Profile and preferences saved." });
      qc.invalidateQueries({ queryKey: profileQuery.queryKey });
    },
    onError: (e) => setProfileMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't save your profile." }),
  });

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changePw = useMutation({
    mutationFn: async () => {
      if (!passwordIsValid(next)) throw new Error("Please meet all the new password requirements.");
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

  const [bank, setBank] = useState("");
  const [nickname, setNickname] = useState("");
  const [type, setType] = useState<"checking" | "savings" | "credit">("checking");
  const [last4, setLast4] = useState("");
  const [balance, setBalance] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBalance, setEditingBalance] = useState("");

  const addAccount = useMutation({
    mutationFn: async () => {
      const amount = Number(balance);
      if (!bank.trim() || !Number.isFinite(amount)) throw new Error("Enter a bank name and valid balance.");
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
  });

  const updateBalance = useMutation({
    mutationFn: async ({ id, amount }: { id: string; amount: number }) => {
      if (!Number.isFinite(amount)) throw new Error("Enter a valid balance.");
      const { error } = await supabase.from("bank_accounts").update({ balance: amount }).eq("id", id);
      if (error) throw error;

    },
    onSuccess: () => {
      setEditingId(null);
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

  const timezoneOptions = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-5 pb-20">
      <h1 className="text-4xl font-extrabold">Settings</h1>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium">What would you like to change?</span>
        <Select
          value={section}
          onValueChange={(value) => {
            setSection(value as SectionKey);
            setEditingId(null);
          }}
        >
          <SelectTrigger
            className="h-auto w-56 rounded-xl bg-card px-4 py-3 text-sm font-semibold"
            aria-label="Choose which settings to show"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SECTIONS.map((s) => (
              <SelectItem key={s.key} value={s.key} className="cursor-pointer">
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {section === "accounts" && (
      <Section title="Bank Accounts">
        {accounts.length === 0 ? (
          <p className="mb-4 text-muted-foreground">No accounts yet. Add one and your Safe to Spend uses its balance.</p>
        ) : (
          <ul className="mb-5 divide-y divide-border">
            {accounts.map((a) => {
              const accountName = a.nickname || a.bank_name;
              return (
                <li key={a.id} className="py-3">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] items-center gap-2">
                    <Landmark className="size-5 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{accountName}</p>
                      <p className="text-sm text-muted-foreground">
                        {a.bank_name}{a.is_test ? " · Test data" : ""} · {a.account_type === "credit" ? "Credit Card" : a.account_type}
                        {a.last4 && ` · ••${a.last4}`}
                      </p>
                    </div>
                    <span className="font-semibold">{money(a.balance, currency)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(a.id);
                        setEditingBalance(amountInput(a.balance));
                      }}
                      aria-label={`Update balance for ${accountName}`}
                      className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeAccount.mutate(a.id)}
                      aria-label={`Remove ${accountName}`}
                      className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {editingId === a.id && (
                    <form
                      className="mt-3 flex flex-wrap items-center gap-2 pl-7"
                      onSubmit={(e) => {
                        e.preventDefault();
                        updateBalance.mutate({ id: a.id, amount: Number(editingBalance) });
                      }}
                    >
                      <input
                        className={`${field} max-w-44`}
                        required
                        type="number"
                        step="any"
                        aria-label={`New balance for ${accountName}`}
                        value={editingBalance}
                        onChange={(e) => setEditingBalance(e.target.value)}
                        onBlur={(e) => setEditingBalance(normalizeAmount(e.target.value))}
                      />
                      <button type="submit" disabled={updateBalance.isPending} className={primaryBtn}>
                        {updateBalance.isPending ? "Saving…" : "Save balance"}
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className={secondaryBtn}>Cancel</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {(addAccount.error || updateBalance.error || removeAccount.error) && (
          <p className="mb-3 text-sm text-destructive">Couldn't update that account. Check the details and try again.</p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addAccount.mutate();
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <input className={field} required maxLength={100} placeholder="Bank name (e.g. Chase)" aria-label="Bank name" value={bank} onChange={(e) => setBank(e.target.value)} />
          <input className={field} maxLength={100} placeholder="Nickname (optional)" aria-label="Nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} />
          <select className={field} aria-label="Account type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="checking">Checking</option>
            <option value="savings">Savings</option>
            <option value="credit">Credit Card</option>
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
            step="any"
            placeholder="Current balance"
            aria-label="Current balance"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            onBlur={(e) => setBalance(normalizeAmount(e.target.value))}
          />
          <button type="submit" disabled={addAccount.isPending} className={primaryBtn}>
            {addAccount.isPending ? "Adding…" : "Add bank account"}
          </button>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            We only keep the last 4 digits. Never enter your full account number or bank password.
          </p>
        </form>
      </Section>
      )}

      {section === "profile" && (
      <>
      <Section title="Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setProfileMsg(null);
            saveProfile.mutate();
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <label className="text-sm font-medium sm:col-span-2">
            Display name
            <input className={`${field} mt-1`} maxLength={100} placeholder="Display name" aria-label="Display name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="text-sm font-medium">
            Phone number
            <input className={`${field} mt-1`} type="tel" maxLength={30} placeholder="(555) 555-0123" aria-label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label className="text-sm font-medium">
            Currency
            <select className={`${field} mt-1`} aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Timezone
            <select className={`${field} mt-1`} aria-label="Timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {timezoneOptions.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Safety buffer ({currency})
            <input
              className={`${field} mt-1`}
              required
              type="number"
              min="0"
              max="1000000"
              step="any"
              aria-label="Safety buffer"
              value={safetyBuffer}
              onChange={(e) => setSafetyBuffer(e.target.value)}
              onBlur={(e) => setSafetyBuffer(normalizeAmount(e.target.value))}
            />
          </label>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            I subtract this buffer from Safe to Spend and warn you when money left after bills falls below it.
          </p>
          <div className="sm:col-span-2">
            <button type="submit" disabled={saveProfile.isPending} className={primaryBtn}>
              {saveProfile.isPending ? "Saving…" : "Save profile"}
            </button>
          </div>
        </form>
        {profileMsg && <p className={`mt-3 text-sm ${profileMsg.ok ? "text-primary" : "text-destructive"}`}>{profileMsg.text}</p>}
        <p className="mt-3 text-sm text-muted-foreground">Signed in as {profile?.email}</p>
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
          className="space-y-3"
        >
          <PasswordInput label="Current password" className={field} required placeholder="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <PasswordInput label="New password" className={field} required placeholder="New password" autoComplete="new-password" showPolicy value={next} onChange={(e) => setNext(e.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={changePw.isPending || !passwordIsValid(next)} className={primaryBtn}>Change password</button>
            <button type="button" onClick={() => sendReset.mutate()} disabled={sendReset.isPending} className="text-sm font-medium text-primary">
              Email me a reset link instead
            </button>
          </div>
          {pwMsg && <p className={`text-sm ${pwMsg.ok ? "text-primary" : "text-destructive"}`}>{pwMsg.text}</p>}
        </form>
      </Section>
      )}

      {section === "budgets" && (
        <Section title="Budgets">
          <BudgetsSettings currency={profile?.currency ?? "USD"} />
        </Section>
      )}

      <button onClick={signOut} className="rounded-full border border-danger-soft-border bg-danger-soft px-5 py-2.5 text-sm font-semibold text-danger-soft-foreground transition-colors hover:bg-danger-soft-hover">
        Log out
      </button>
    </main>
  );
}
