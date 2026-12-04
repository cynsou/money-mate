// MoneyMate – Feature 3: "Connect a bank" + "Sync now" panel.
//
// Drop it on the Transactions page or in Settings:
//   <BankConnectionPanel supabase={supabase} onTransactionsChanged={reloadTransactions} />
//
// Styling is plain Tailwind so Feature 1 can restyle it to match the app.
// Colours always come with a text label or icon, never colour alone.
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { usePlaidConnection } from './usePlaidConnection';
import { accountLabel, formatLastSynced, type StatusMessage, type Tone } from './plaid-ui-helpers';
import type { BankConnection } from './plaid-api';

const TONE_STYLE: Record<Tone, { box: string; icon: string; label: string }> = {
  success: { box: 'border-green-300 bg-green-50 text-green-900', icon: '✓', label: 'Done' },
  info: { box: 'border-blue-300 bg-blue-50 text-blue-900', icon: 'ℹ', label: 'Note' },
  warning: { box: 'border-amber-300 bg-amber-50 text-amber-900', icon: '⚠', label: 'Heads up' },
  error: { box: 'border-red-300 bg-red-50 text-red-900', icon: '✕', label: 'Problem' },
};

const CONNECTION_STATUS: Record<BankConnection['status'], { text: string; style: string }> = {
  active: { text: '✓ Connected', style: 'text-green-800' },
  login_required: { text: '⚠ Needs you to log in again', style: 'text-amber-800' },
  error: { text: '✕ Not updating', style: 'text-red-800' },
  removed: { text: 'Disconnected', style: 'text-gray-600' },
};

/** Re-renders every minute so "5 min ago" stays true. */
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
    <span className="inline-flex items-center rounded-full border border-purple-300 bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-900">
      🧪 Test bank (sandbox)
    </span>
  );
}

function StatusBanner({ status }: { status: StatusMessage }) {
  const s = TONE_STYLE[status.tone];
  return (
    <div role="status" aria-live="polite" className={`flex gap-2 rounded-lg border px-3 py-2 text-base ${s.box}`}>
      <span aria-hidden="true">{s.icon}</span>
      <span>
        <span className="sr-only">{s.label}: </span>
        {status.text}
      </span>
    </div>
  );
}

const buttonBase =
  'min-h-[44px] rounded-lg px-4 py-2 text-base font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';

export function BankConnectionPanel({
  supabase,
  onTransactionsChanged,
}: {
  supabase: SupabaseClient;
  onTransactionsChanged?: () => void;
}) {
  const plaid = usePlaidConnection(supabase, { onTransactionsChanged });
  const now = useNow();

  return (
    <section aria-labelledby="bank-connection-title" className="space-y-4 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="bank-connection-title" className="text-lg font-semibold text-gray-900">
          Your bank
        </h2>
        {plaid.isSandbox && <TestBankBadge />}
      </div>

      {plaid.connections.length > 0 ? (
        <ul className="space-y-2">
          {plaid.connections.map((c) => {
            const s = CONNECTION_STATUS[c.status];
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-base">
                <span className="font-medium text-gray-900">🏦 {c.institution_name ?? 'Your bank'}</span>
                <span className={`text-sm ${s.style}`}>{s.text}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-base text-gray-700">
          Connect your checking account so MoneyMate can track your spending for you. No typing in every coffee.
        </p>
      )}

      {plaid.justConnected && (
        <div className="rounded-lg bg-gray-50 p-3 text-base text-gray-800">
          <p className="font-medium">Connected to {plaid.justConnected.institution_name}:</p>
          <ul className="mt-1 list-inside list-disc">
            {plaid.justConnected.accounts.map((a) => (
              <li key={a.id}>{accountLabel(a)}</li>
            ))}
          </ul>
        </div>
      )}

      {plaid.status && <StatusBanner status={plaid.status} />}
      {plaid.busy && (
        <p role="status" aria-live="polite" className="text-base text-gray-700">
          <span aria-hidden="true">⏳ </span>
          {plaid.phaseText}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={plaid.connect}
          disabled={plaid.busy}
          className={`${buttonBase} bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-600`}
        >
          {plaid.hasBank ? 'Connect another bank' : 'Connect a bank'}
        </button>

        {plaid.hasBank && (
          <button
            type="button"
            onClick={plaid.syncNow}
            disabled={plaid.busy}
            className={`${buttonBase} border border-gray-300 bg-white text-gray-900 hover:bg-gray-50 focus-visible:ring-gray-500`}
          >
            {plaid.phase === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
        )}
      </div>

      {plaid.hasBank && (
        <p className="text-sm text-gray-600">Last synced: {formatLastSynced(plaid.lastSyncedAt, now)}</p>
      )}

      {plaid.isSandbox && (
        <p className="text-sm text-gray-600">
          Test bank login: <code className="rounded bg-gray-100 px-1">user_good</code> /{' '}
          <code className="rounded bg-gray-100 px-1">pass_good</code>. No real bank or money is involved.
        </p>
      )}
    </section>
  );
}
