// MoneyMate – Feature 3: React hook behind "Connect bank via Plaid" and "Sync transactions".
//
// Flow when the user taps Connect:
//   ask our server for a link_token -> open Plaid's popup ->
//   popup gives a public_token -> our server exchanges and saves it ->
//   first sync pulls the transactions.
import { useCallback, useEffect, useState } from "react";
import {
  createLinkToken,
  exchangePublicToken,
  loadBankConnections,
  syncTransactions,
  type AnySupabaseClient,
  type BankConnection,
  type ExchangeResponse,
} from "./plaid-api";
import { latestSyncTime, summarizeSync, type StatusMessage } from "./plaid-ui-helpers";
import { usePlaidLink, type PlaidLinkOnExit, type PlaidLinkOnSuccess } from "./usePlaidLinkScript";

/** What the screen should say is happening right now. */
export type PlaidPhase = "idle" | "preparing" | "linking" | "saving" | "syncing";

export const PHASE_TEXT: Record<PlaidPhase, string> = {
  idle: "",
  preparing: "Preparing secure Plaid Sandbox session…",
  linking: "Complete sign-in inside the Plaid window.",
  saving: "Saving connected accounts…",
  syncing: "Importing latest transactions…",
};

function messageOf(e: unknown): string {
  return e instanceof Error && e.message
    ? e.message
    : "Couldn't complete the bank connection. Try again.";
}

export function usePlaidConnection(
  supabase: AnySupabaseClient,
  options: { onTransactionsChanged?: (() => void) | undefined } = {},
) {
  const { onTransactionsChanged } = options;
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [openWhenReady, setOpenWhenReady] = useState(false);
  const [phase, setPhase] = useState<PlaidPhase>("idle");
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [justConnected, setJustConnected] = useState<ExchangeResponse | null>(null);

  const refreshConnections = useCallback(async () => {
    try {
      setConnections(await loadBankConnections(supabase));
    } catch (e) {
      setStatus({ tone: "error", text: messageOf(e) });
    }
  }, [supabase]);

  useEffect(() => {
    void refreshConnections();
  }, [refreshConnections]);

  const runSync = useCallback(
    async (plaidItemId?: string) => {
      setPhase("syncing");
      try {
        const result = await syncTransactions(supabase, plaidItemId);
        setStatus(summarizeSync(result.items));
        onTransactionsChanged?.();
      } catch (e) {
        setStatus({ tone: "error", text: messageOf(e) });
      } finally {
        setPhase("idle");
        await refreshConnections();
      }
    },
    [supabase, onTransactionsChanged, refreshConnections],
  );

  // Plaid popup finished successfully.
  const onSuccess = useCallback<PlaidLinkOnSuccess>(
    async (publicToken, metadata) => {
      setLinkToken(null); // a link_token is single use
      setPhase("saving");
      try {
        const connected = await exchangePublicToken(
          supabase,
          publicToken,
          metadata.institution?.name,
        );
        setJustConnected(connected);
        await runSync(connected.plaid_item_id);
      } catch (e) {
        setStatus({ tone: "error", text: messageOf(e) });
        setPhase("idle");
      }
    },
    [supabase, runSync],
  );

  // Plaid popup closed without connecting (user cancelled, or an error).
  const onExit = useCallback<PlaidLinkOnExit>((err) => {
    setLinkToken(null);
    setPhase("idle");
    if (err) {
      setStatus({
        tone: "warning",
        text: "Bank connection closed before finishing. You can retry whenever ready.",
      });
    }
  }, []);

  const { open, ready } = usePlaidLink({ token: linkToken, onSuccess, onExit });

  // Open the popup as soon as Plaid has loaded with our token.
  useEffect(() => {
    if (openWhenReady && ready) {
      setOpenWhenReady(false);
      setPhase("linking");
      open();
    }
  }, [openWhenReady, ready, open]);

  const connect = useCallback(async () => {
    setStatus(null);
    setJustConnected(null);
    setPhase("preparing");
    try {
      const { link_token } = await createLinkToken(supabase);
      setLinkToken(link_token);
      setOpenWhenReady(true);
    } catch (e) {
      setStatus({ tone: "error", text: messageOf(e) });
      setPhase("idle");
    }
  }, [supabase]);

  const syncNow = useCallback(() => runSync(), [runSync]);

  return {
    connect,
    syncNow,
    phase,
    phaseText: PHASE_TEXT[phase],
    busy: phase !== "idle",
    status,
    connections,
    hasBank: connections.length > 0,
    justConnected,
    lastSyncedAt: latestSyncTime(connections),
    isSandbox: connections.length === 0 || connections.some((c) => c.environment === "sandbox"),
  };
}
