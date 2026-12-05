// MoneyMate – Feature 3: "Connect bank via Plaid" + "Sync transactions" panel.
// Restyled to follow DESIGN.md and the No UI Slop skill (semantic oklch tokens,
// Lucide icons instead of emojis, >= 44px touch targets, and clear recovery actions).
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Landmark, Loader2, RefreshCw } from "lucide-react";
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
    label: "Attention",
  },
  error: {
    box: "border-destructive/30 bg-status-risk-subtle text-status-risk-subtle-foreground",
    icon: <AlertTriangle className="mt-0.5 size-4 shrink-0" />,
    label: "Error",
  },
};

const CONNECTION_STATUS: Record<BankConnection["status"], { text: string; badgeCls: string }> = {
  active: {
    text: "Connected",
    badgeCls: "bg-status-safe-subtle text-status-safe-subtle-foreground",
  },
  login_required: {
    text: "Re-login required",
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

/** Re-renders every minute so "5 min ago" stays accurate. */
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
      {status.tone === "error" && onFallbackSandboxSync && !sandboxSynced && (
        <div className="mt-3 pl-6">
          <button
            type="button"
            onClick={onFallbackSandboxSync}
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
          >
            Import local sandbox transactions instead
          </button>
        </div>
      )}
    </div>
  );
}

export function BankConnectionPanel({
  supabase,
  onTransactionsChanged,
  onFallbackSandboxSync,
  sandboxSynced,
}: {
  supabase: AnySupabaseClient;
  onTransactionsChanged?: (() => void) | undefined;
  onFallbackSandboxSync?: (() => void) | undefined;
  sandboxSynced?: boolean | undefined;
}) {
  const plaid = usePlaidConnection(supabase, { onTransactionsChanged });
  const now = useNow();

  return (
    <section
      aria-labelledby="bank-connection-title"
      className="space-y-4 rounded-2xl border border-border bg-card p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="bank-connection-title" className="text-xl font-bold text-foreground">
            Plaid bank sync
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Link a test institution to import checking accounts and posted purchases automatically.
          </p>
        </div>
        {plaid.isSandbox && <TestBankBadge />}
      </div>

      {plaid.connections.length > 0 ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-background px-4">
          {plaid.connections.map((c) => {
            const s = CONNECTION_STATUS[c.status];
            return (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                  <Landmark className="size-4 text-primary" />
                  {c.institution_name ?? "Connected institution"}
                </span>
                <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${s.badgeCls}`}>
                  {s.text}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          No Plaid bank linked yet. Connect a test bank below using Sandbox credentials, or enter
          balances manually in the next section.
        </p>
      )}

      {plaid.justConnected && (
        <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-sm text-foreground">
          <p className="font-semibold">Linked {plaid.justConnected.institution_name}:</p>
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

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={plaid.connect}
          disabled={plaid.busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Landmark className="size-4" />
          {plaid.hasBank ? "Connect another bank" : "Connect bank via Plaid"}
        </button>

        {plaid.hasBank && (
          <button
            type="button"
            onClick={plaid.syncNow}
            disabled={plaid.busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${plaid.phase === "syncing" ? "animate-spin" : ""}`} />
            {plaid.phase === "syncing" ? "Syncing transactions…" : "Sync transactions"}
          </button>
        )}

        {onFallbackSandboxSync && (
          <button
            type="button"
            onClick={onFallbackSandboxSync}
            disabled={Boolean(sandboxSynced)}
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
          >
            {sandboxSynced ? "Sample activity imported" : "Import sample bank activity"}
          </button>
        )}
      </div>

      {plaid.hasBank && (
        <p className="text-xs text-muted-foreground">
          Last synced:{" "}
          <span className="font-medium text-foreground">
            {formatLastSynced(plaid.lastSyncedAt, now)}
          </span>
        </p>
      )}

      {plaid.isSandbox && (
        <p className="text-xs text-muted-foreground">
          Sandbox credentials:{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
            user_good
          </code>{" "}
          /{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
            pass_good
          </code>
          . No real bank credentials or funds are used.
        </p>
      )}
    </section>
  );
}
