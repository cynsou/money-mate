// MoneyMate – Feature 3: React hook behind Plaid bank verification,
// same-link account updates (`account_selection_enabled: true`), and balance/transaction sync.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  completePlaidLinkFn,
  createPlaidLinkTokenFn,
  disconnectPlaidFn,
  getPlaidStatusFn,
} from "@/lib/plaid.functions";
import type { Transaction } from "@/lib/money";
import {
  createLinkToken as createEdgeLinkToken,
  exchangePublicToken as exchangeEdgePublicToken,
  loadBankConnections,
  syncTransactions as syncEdgeTransactions,
  type AnySupabaseClient,
  type BankConnection,
  type ExchangeResponse,
} from "./plaid-api";
import {
  PLAID_SYNC_EVENT,
  readStoredPlaidLinks,
  removeStoredPlaidLink,
  upsertStoredPlaidLink,
  type StoredPlaidLinkMeta,
} from "./plaidLinkStore";
import { latestSyncTime, summarizeSync, type StatusMessage } from "./plaid-ui-helpers";
import { usePlaidLink, type PlaidLinkOnExit, type PlaidLinkOnSuccess } from "./usePlaidLinkScript";

export type PlaidPhase = "idle" | "preparing" | "linking" | "saving" | "syncing";

export const PHASE_TEXT: Record<PlaidPhase, string> = {
  idle: "",
  preparing: "Opening Plaid bank verification…",
  linking: "Select your accounts in the Plaid window.",
  saving: "Saving verified accounts and importing transactions…",
  syncing: "Refreshing balances and transactions from Plaid…",
};

function messageOf(e: unknown): string {
  return e instanceof Error && e.message
    ? e.message
    : "Couldn't complete the bank connection. Please try again.";
}

export interface UsePlaidConnectionOptions {
  userId?: string | null | undefined;
  savedBanks?: Array<{ bank_name: string }> | undefined;
  onTransactionsChanged?: (() => void) | undefined;
  onPlaidTransactionsImported?: ((txs: Transaction[]) => void) | undefined;
}

export function usePlaidConnection(
  supabase: AnySupabaseClient,
  options: UsePlaidConnectionOptions = {},
) {
  const { userId, savedBanks, onTransactionsChanged, onPlaidTransactionsImported } = options;

  const getStatusServer = useServerFn(getPlaidStatusFn);
  const createTokenServer = useServerFn(createPlaidLinkTokenFn);
  const completeLinkServer = useServerFn(completePlaidLinkFn);
  const disconnectServer = useServerFn(disconnectPlaidFn);

  const fnsRef = useRef({
    getStatusServer,
    createTokenServer,
    completeLinkServer,
    disconnectServer,
  });
  fnsRef.current = {
    getStatusServer,
    createTokenServer,
    completeLinkServer,
    disconnectServer,
  };

  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [openWhenReady, setOpenWhenReady] = useState(false);
  const [phase, setPhase] = useState<PlaidPhase>("idle");
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [plaidConfigured, setPlaidConfigured] = useState<boolean | null>(null);
  const [storedLinks, setStoredLinks] = useState<StoredPlaidLinkMeta[]>(() =>
    readStoredPlaidLinks(userId),
  );
  const [edgeConnections, setEdgeConnections] = useState<BankConnection[]>([]);
  const [justConnected, setJustConnected] = useState<ExchangeResponse | null>(null);

  // Tracks whether the currently open Plaid popup is updating an existing sealed link vs new link
  const activeUpdateLinkRef = useRef<StoredPlaidLinkMeta | null>(null);
  const usingEdgeFallbackRef = useRef<boolean>(false);

  const refreshLocalAndRemote = useCallback(async () => {
    setStoredLinks(readStoredPlaidLinks(userId));
    try {
      const s = await fnsRef.current.getStatusServer();
      setPlaidConfigured(s.configured);
    } catch {
      // Server status check optional in test environments
    }
    try {
      setEdgeConnections(await loadBankConnections(supabase));
    } catch {
      // Ignore if mm_schema_v1 isn't used
    }
  }, [supabase, userId]);

  useEffect(() => {
    void refreshLocalAndRemote();
    if (typeof window === "undefined") return;
    const onSync = () => setStoredLinks(readStoredPlaidLinks(userId));
    window.addEventListener(PLAID_SYNC_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      window.removeEventListener(PLAID_SYNC_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, [refreshLocalAndRemote, userId]);

  // Merge stored sealed links, edge connections, and distinct bank names in `public.bank_accounts`
  const connections: Array<
    BankConnection & { sealedItem?: string | undefined; canUpdateSameLink: boolean }
  > = (() => {
    const map = new Map<
      string,
      BankConnection & { sealedItem?: string | undefined; canUpdateSameLink: boolean }
    >();

    for (const sl of storedLinks) {
      map.set(sl.institutionName.toLowerCase(), {
        id: sl.itemId,
        status: "active",
        environment: sl.environment,
        last_synced_at: sl.lastSyncedAt,
        institution_name: sl.institutionName,
        sealedItem: sl.sealedItem,
        canUpdateSameLink: true,
      });
    }

    for (const ec of edgeConnections) {
      const key = (ec.institution_name ?? ec.id).toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          ...ec,
          canUpdateSameLink: false,
        });
      }
    }

    for (const sb of savedBanks ?? []) {
      const name = sb.bank_name.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          id: `bank-${key}`,
          status: "active",
          environment: "sandbox",
          last_synced_at: null,
          institution_name: name,
          canUpdateSameLink: false,
        });
      }
    }

    return [...map.values()];
  })();

  const syncNow = useCallback(
    async (targetInstitution?: string) => {
      setStatus(null);
      const candidates = targetInstitution
        ? storedLinks.filter(
            (l) => l.institutionName.toLowerCase() === targetInstitution.toLowerCase(),
          )
        : storedLinks;

      if (candidates.length === 0) {
        if (edgeConnections.length > 0) {
          setPhase("syncing");
          try {
            const res = await syncEdgeTransactions(supabase);
            setStatus(summarizeSync(res.items));
            onTransactionsChanged?.();
          } catch (e) {
            setStatus({ tone: "error", text: messageOf(e) });
          } finally {
            setPhase("idle");
            await refreshLocalAndRemote();
          }
          return;
        }
        setStatus({
          tone: "info",
          text: "Reconnect this bank once with Plaid Link to enable one-click live refresh.",
        });
        return;
      }

      setPhase("syncing");
      try {
        let totalTx = 0;
        for (const item of candidates) {
          const bundle = await fnsRef.current.completeLinkServer({
            data: {
              sealedItem: item.sealedItem,
              institutionName: item.institutionName,
            },
          });
          upsertStoredPlaidLink(userId, {
            itemId: bundle.plaidItemId,
            institutionName: bundle.institutionName,
            environment: bundle.environment,
            sealedItem: bundle.sealedItem,
            lastSyncedAt: bundle.syncedAt,
          });
          if (bundle.transactions.length > 0) {
            totalTx += bundle.transactions.length;
            onPlaidTransactionsImported?.(bundle.transactions);
          }
        }
        setStoredLinks(readStoredPlaidLinks(userId));
        onTransactionsChanged?.();
        setStatus({
          tone: "success",
          text:
            totalTx > 0
              ? `Synced balances and ${totalTx} posted transaction${totalTx === 1 ? "" : "s"} from Plaid.`
              : "Account balances are up to date with Plaid.",
        });
      } catch (e) {
        setStatus({ tone: "error", text: messageOf(e) });
      } finally {
        setPhase("idle");
      }
    },
    [
      edgeConnections.length,
      onPlaidTransactionsImported,
      onTransactionsChanged,
      refreshLocalAndRemote,
      storedLinks,
      supabase,
      userId,
    ],
  );

  const onSuccess = useCallback<PlaidLinkOnSuccess>(
    async (publicToken, metadata) => {
      setLinkToken(null);
      setPhase("saving");
      const updatingMeta = activeUpdateLinkRef.current;
      activeUpdateLinkRef.current = null;

      try {
        if (usingEdgeFallbackRef.current) {
          const connected = await exchangeEdgePublicToken(
            supabase,
            publicToken,
            metadata.institution?.name ?? undefined,
          );
          setJustConnected(connected);
          const syncRes = await syncEdgeTransactions(supabase, connected.plaid_item_id);
          setStatus(summarizeSync(syncRes.items));
          onTransactionsChanged?.();
          await refreshLocalAndRemote();
          return;
        }

        const instName = metadata.institution?.name ?? updatingMeta?.institutionName ?? undefined;
        const bundle = await fnsRef.current.completeLinkServer({
          data: {
            ...(publicToken ? { publicToken } : {}),
            ...(updatingMeta?.sealedItem ? { sealedItem: updatingMeta.sealedItem } : {}),
            ...(instName ? { institutionName: instName } : {}),
          },
        });

        upsertStoredPlaidLink(userId, {
          itemId: bundle.plaidItemId,
          institutionName: bundle.institutionName,
          environment: bundle.environment,
          sealedItem: bundle.sealedItem,
          lastSyncedAt: bundle.syncedAt,
        });
        setStoredLinks(readStoredPlaidLinks(userId));

        if (bundle.transactions.length > 0) {
          onPlaidTransactionsImported?.(bundle.transactions);
        }
        onTransactionsChanged?.();

        setJustConnected({
          ok: true,
          plaid_item_id: bundle.plaidItemId,
          institution_name: bundle.institutionName,
          environment: bundle.environment,
          accounts: bundle.accounts.map((a) => ({
            id: a.id,
            name: a.nickname || a.bank_name,
            mask: a.last4 || null,
            type: a.account_type,
          })),
        });

        setStatus({
          tone: "success",
          text: updatingMeta
            ? `Updated ${bundle.institutionName} (${bundle.accounts.length} checking/savings account${bundle.accounts.length === 1 ? "" : "s"} active on this link).`
            : `Verified ${bundle.institutionName} and synced ${bundle.accounts.length} account${bundle.accounts.length === 1 ? "" : "s"}${bundle.transactions.length > 0 ? ` + ${bundle.transactions.length} transactions` : ""}.`,
        });
      } catch (e) {
        setStatus({ tone: "error", text: messageOf(e) });
      } finally {
        setPhase("idle");
      }
    },
    [onPlaidTransactionsImported, onTransactionsChanged, refreshLocalAndRemote, supabase, userId],
  );

  const onExit = useCallback<PlaidLinkOnExit>((err) => {
    setLinkToken(null);
    activeUpdateLinkRef.current = null;
    setPhase("idle");
    if (err) {
      setStatus({
        tone: "warning",
        text:
          err.display_message ||
          "Plaid verification closed before finishing. You can retry anytime.",
      });
    }
  }, []);

  const { open, ready } = usePlaidLink({ token: linkToken, onSuccess, onExit });

  useEffect(() => {
    if (openWhenReady && ready) {
      setOpenWhenReady(false);
      setPhase("linking");
      open();
    }
  }, [openWhenReady, ready, open]);

  const startPlaidLink = useCallback(
    async (updateTarget?: StoredPlaidLinkMeta) => {
      setStatus(null);
      setJustConnected(null);
      setPhase("preparing");
      activeUpdateLinkRef.current = updateTarget ?? null;
      usingEdgeFallbackRef.current = false;

      try {
        const res = await fnsRef.current.createTokenServer({
          data: updateTarget ? { sealedItem: updateTarget.sealedItem } : {},
        });

        if (res.configured && res.link_token) {
          setPlaidConfigured(true);
          setLinkToken(res.link_token);
          setOpenWhenReady(true);
          return;
        }

        // Secondary fallback: try Supabase Edge Function (`plaid-create-link-token`) if secrets live in Supabase
        try {
          const edgeRes = await createEdgeLinkToken(supabase);
          if (edgeRes.link_token) {
            usingEdgeFallbackRef.current = true;
            setPlaidConfigured(true);
            setLinkToken(edgeRes.link_token);
            setOpenWhenReady(true);
            return;
          }
        } catch {
          // Neither server env nor Supabase Edge Functions have PLAID_CLIENT_ID / PLAID_SECRET yet
        }

        setPlaidConfigured(false);
        setPhase("idle");
        setStatus({
          tone: "warning",
          text: "Plaid API keys aren't set on this server yet. Add PLAID_CLIENT_ID and PLAID_SECRET (with PLAID_ENV=sandbox) in Secrets to open live Plaid Link.",
        });
      } catch (e) {
        setStatus({ tone: "error", text: messageOf(e) });
        setPhase("idle");
      }
    },
    [supabase],
  );

  const connect = useCallback(() => startPlaidLink(undefined), [startPlaidLink]);

  /**
   * Opens Plaid Link on the SAME existing Item (`account_selection_enabled: true`)
   * so the user can add or update checking/savings accounts on their existing bank link.
   */
  const updateAccountsOnSameLink = useCallback(
    (institutionName?: string) => {
      const target = institutionName
        ? storedLinks.find((l) => l.institutionName.toLowerCase() === institutionName.toLowerCase())
        : storedLinks[0];
      return startPlaidLink(target);
    },
    [startPlaidLink, storedLinks],
  );

  const disconnect = useCallback(
    async (institutionName: string) => {
      setStatus(null);
      setPhase("saving");
      const match = storedLinks.find(
        (l) => l.institutionName.toLowerCase() === institutionName.toLowerCase(),
      );
      try {
        await fnsRef.current.disconnectServer({
          data: {
            institutionName,
            ...(match?.sealedItem ? { sealedItem: match.sealedItem } : {}),
          },
        });
        removeStoredPlaidLink(userId, institutionName, match?.itemId);
        setStoredLinks(readStoredPlaidLinks(userId));
        onTransactionsChanged?.();
        setStatus({
          tone: "info",
          text: `Disconnected ${institutionName}.`,
        });
      } catch (e) {
        setStatus({ tone: "error", text: messageOf(e) });
      } finally {
        setPhase("idle");
      }
    },
    [onTransactionsChanged, storedLinks, userId],
  );

  return {
    connect,
    updateAccountsOnSameLink,
    syncNow: () => syncNow(),
    disconnect,
    phase,
    phaseText: PHASE_TEXT[phase],
    busy: phase !== "idle",
    status,
    plaidConfigured,
    connections,
    hasBank: connections.length > 0,
    hasUpdatableLink: storedLinks.length > 0,
    justConnected,
    lastSyncedAt: latestSyncTime(connections),
    isSandbox: connections.length === 0 || connections.some((c) => c.environment === "sandbox"),
  };
}
