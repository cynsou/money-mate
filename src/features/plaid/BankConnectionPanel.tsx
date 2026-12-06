// MoneyMate – Feature 3: Plaid Bank Verification, Same-Link Account Selection Update, & Sync Panel.
// Built to follow DESIGN.md and the No UI Slop skill.
import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { Transaction } from "@/lib/money";
import { money } from "@/lib/money";
import { usePlaidConnection } from "./usePlaidConnection";
import { accountLabel, formatLastSynced, type StatusMessage, type Tone } from "./plaid-ui-helpers";
import type { AnySupabaseClient, BankConnection } from "./plaid-api";

const TONE_STYLE: Record<Tone, { box: string; icon: ReactNode; label: string }> = {
  success: {
    box: "border-primary/30 bg-status-safe-subtle text-status-safe-subtle-foreground",
    icon: <CheckCircle2 className="mt-0.5 size-4 shrink-0" />,
    label: "Completed",
  },
  info: {
    box: "border-border bg-muted text-foreground",
    icon: <Info className="mt-0.5 size-4 shrink-0 text-primary" />,
    label: "Note",
  },
  warning: {
    box: "border-border bg-status-caution-subtle text-status-caution-subtle-foreground",
    icon: <AlertTriangle className="mt-0.5 size-4 shrink-0" />,
    label: "Setup note",
  },
  error: {
    box: "border-destructive/30 bg-status-risk-subtle text-status-risk-subtle-foreground",
    icon: <AlertTriangle className="mt-0.5 size-4 shrink-0" />,
    label: "Error",
  },
};

const CONNECTION_STATUS: Record<BankConnection["status"], { text: string; badgeCls: string }> = {
  active: {
    text: "Verified via Plaid",
    badgeCls: "bg-status-safe-subtle text-status-safe-subtle-foreground",
  },
  login_required: {
    text: "Re-verify login",
    badgeCls: "bg-status-caution-subtle text-status-caution-subtle-foreground",
  },
  error: {
    text: "Sync paused",
    badgeCls: "bg-status-risk-subtle text-status-risk-subtle-foreground",
  },
  removed: {
    text: "Disconnected",
    badgeCls: "bg-muted text-muted-foreground",
  },
};

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function TestBankBadge() {
  return (
    <span className="inline-flex items-center rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
      Plaid Sandbox
    </span>
  );
}

export interface SavedBankRow {
  id: string;
  bank_name: string;
  nickname: string;
  account_type: string;
  last4: string;
  balance: number;
}

function StatusBanner({
  status,
  onFallbackSandboxSync,
  sandboxSynced,
}: {
  status: StatusMessage;
  onFallbackSandboxSync?: (() => void) | undefined;
  sandboxSynced?: boolean | undefined;
}) {
  const s = TONE_STYLE[status.tone];
  return (
    <div
      role={status.tone === "error" ? "alert" : "status"}
      aria-live="polite"
      className={`rounded-xl border p-3.5 text-sm ${s.box}`}
    >
      <div className="flex items-start gap-2.5">
        {s.icon}
        <p className="leading-relaxed">
          <span className="sr-only">{s.label}: </span>
          {status.text}
        </p>
      </div>
      {(status.tone === "error" || status.tone === "warning") &&
        onFallbackSandboxSync &&
        !sandboxSynced && (
          <div className="mt-3 pl-6">
            <button
              type="button"
              onClick={onFallbackSandboxSync}
              className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              Load local sample demo transactions
            </button>
          </div>
        )}
    </div>
  );
}

export function BankConnectionPanel({
  supabase,
  userId,
  savedAccounts,
  onRemoveSingleAccount,
  onTransactionsChanged,
  onPlaidTransactionsImported,
  onFallbackSandboxSync,
  sandboxSynced,
}: {
  supabase: AnySupabaseClient;
  userId?: string | null | undefined;
  savedAccounts?: SavedBankRow[] | undefined;
  onRemoveSingleAccount?: ((accountId: string) => void) | undefined;
  onTransactionsChanged?: (() => void) | undefined;
  onPlaidTransactionsImported?: ((txs: Transaction[]) => void) | undefined;
  onFallbackSandboxSync?: (() => void) | undefined;
  sandboxSynced?: boolean | undefined;
}) {
  const plaid = usePlaidConnection(supabase, {
    userId,
    savedBanks: savedAccounts,
    onTransactionsChanged,
    onPlaidTransactionsImported,
  });
  const now = useNow();

  return (
    <section
      aria-labelledby="bank-connection-title"
      className="space-y-5 rounded-2xl border border-border bg-card p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="bank-connection-title" className="text-xl font-bold text-foreground">
            {plaid.hasBank ? "Connected Plaid bank accounts" : "Verify your bank with Plaid"}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {plaid.hasBank
              ? "Update account selection on your existing Plaid link, sync the latest balances, or link an additional institution."
              : "Sign in through Plaid Link using your demo test user credentials to import checking and savings accounts automatically."}
          </p>
        </div>
        {plaid.isSandbox && <TestBankBadge />}
      </div>

      {plaid.plaidConfigured === false && (
        <div
          role="status"
          className="rounded-xl border border-border bg-status-caution-subtle p-4 text-sm text-status-caution-subtle-foreground"
        >
          <p className="font-semibold">Plaid Sandbox keys required in Secrets</p>
          <p className="mt-1 text-xs leading-relaxed">
            Add{" "}
            <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono">
              PLAID_CLIENT_ID
            </code>{" "}
            and{" "}
            <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono">PLAID_SECRET</code>{" "}
            (plus optional{" "}
            <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono">
              PLAID_ENV=sandbox
            </code>
            ) in your project Secrets so Plaid Link can verify your demo user&apos;s mock bank data.
          </p>
        </div>
      )}

      {/* Linked Institutions & Individual Accounts */}
      {plaid.connections.length > 0 ? (
        <div className="space-y-3">
          {plaid.connections.map((c) => {
            const instName = c.institution_name ?? "Connected institution";
            const s = CONNECTION_STATUS[c.status];
            const matchingAccounts = (savedAccounts ?? []).filter(
              (a) => a.bank_name.toLowerCase() === instName.toLowerCase(),
            );

            return (
              <div key={c.id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Landmark className="size-5 text-primary" />
                    <div>
                      <p className="text-sm font-bold text-foreground">{instName}</p>
                      <p className="text-xs text-muted-foreground">
                        Last synced: {formatLastSynced(c.last_synced_at, now)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${s.badgeCls}`}>
                      {s.text}
                    </span>
                    <button
                      type="button"
                      disabled={plaid.busy}
                      onClick={() => plaid.updateAccountsOnSameLink(instName)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      <SlidersHorizontal className="size-3.5" />
                      Update / add accounts
                    </button>
                    <button
                      type="button"
                      disabled={plaid.busy}
                      onClick={() => void plaid.disconnect(instName)}
                      aria-label={`Disconnect ${instName}`}
                      className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-destructive disabled:opacity-50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>

                {matchingAccounts.length > 0 && (
                  <ul className="mt-3 divide-y divide-border/70 border-t border-border/70 pt-2 text-sm">
                    {matchingAccounts.map((acc) => (
                      <li key={acc.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {acc.nickname || acc.bank_name}
                            {acc.last4 ? ` ••${acc.last4}` : ""}
                          </p>
                          <p className="text-xs capitalize text-muted-foreground">
                            {acc.account_type}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold tabular-nums text-foreground">
                            {money(acc.balance)}
                          </span>
                          {onRemoveSingleAccount && (
                            <button
                              type="button"
                              onClick={() => onRemoveSingleAccount(acc.id)}
                              aria-label={`Remove account ${acc.nickname || acc.bank_name}`}
                              className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-background/60 p-5 text-sm">
          <p className="font-semibold text-foreground">No bank accounts verified yet</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            Click <strong>Verify &amp; add bank with Plaid</strong> below, choose any test bank in
            the Plaid window (for example <em>First Platypus Bank</em>), and sign in with your demo
            test user credentials to pull in that user&apos;s mock checking, savings, and
            transaction history.
          </p>
        </div>
      )}

      {plaid.justConnected && (
        <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-sm text-foreground">
          <p className="font-semibold">
            Active accounts on {plaid.justConnected.institution_name}:
          </p>
          <ul className="mt-1.5 list-inside list-disc text-xs text-muted-foreground">
            {plaid.justConnected.accounts.map((a) => (
              <li key={a.id}>{accountLabel(a)}</li>
            ))}
          </ul>
        </div>
      )}

      {plaid.status && (
        <StatusBanner
          status={plaid.status}
          onFallbackSandboxSync={onFallbackSandboxSync}
          sandboxSynced={sandboxSynced}
        />
      )}

      {plaid.busy && (
        <p
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin text-primary" />
          {plaid.phaseText}
        </p>
      )}

      {/* Primary & secondary action bar */}
      <div className="flex flex-wrap items-center gap-3">
        {plaid.hasBank ? (
          <>
            <button
              type="button"
              onClick={() => plaid.updateAccountsOnSameLink()}
              disabled={plaid.busy}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <SlidersHorizontal className="size-4" />
              Update or add accounts on same link
            </button>

            <button
              type="button"
              onClick={plaid.syncNow}
              disabled={plaid.busy}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`size-4 ${plaid.phase === "syncing" ? "animate-spin" : ""}`} />
              {plaid.phase === "syncing" ? "Syncing…" : "Sync balances & transactions"}
            </button>

            <button
              type="button"
              onClick={plaid.connect}
              disabled={plaid.busy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="size-4" />
              Link another bank
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={plaid.connect}
            disabled={plaid.busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Landmark className="size-4" />
            Verify &amp; add bank with Plaid
          </button>
        )}
      </div>

      {plaid.isSandbox && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          <strong>Demo Sandbox tip:</strong> Inside Plaid Link, enter your team&apos;s Plaid Sandbox
          demo username and password (or Plaid&apos;s standard{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
            user_good
          </code>{" "}
          /{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
            pass_good
          </code>
          ) to import that test user&apos;s mock accounts and transactions. No real bank credentials
          are ever used.
        </p>
      )}
    </section>
  );
}
