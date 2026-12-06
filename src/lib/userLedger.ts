import { useCallback, useEffect, useMemo, useState } from "react";
import {
  accountFor,
  demoAccount,
  type Account,
  type Bill,
  type Bucket,
  type Goal,
  type Transaction,
} from "./money";

interface StoredLedgerData {
  bills: Bill[];
  transactions: Transaction[];
  goals: Goal[];
  monthlyIncome: number;
  sandboxSynced?: boolean;
}

const STORAGE_PREFIX = "moneymate_ledger_v1:";
const SYNC_EVENT = "moneymate:ledger-updated";

function getStorageKey(userId?: string | null): string {
  return `${STORAGE_PREFIX}${userId || "guest"}`;
}

function readStoredLedger(userId?: string | null): StoredLedgerData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLedgerData>;
    if (
      !Array.isArray(parsed.bills) ||
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.goals)
    ) {
      return null;
    }
    return {
      bills: parsed.bills,
      transactions: parsed.transactions,
      goals: parsed.goals,
      monthlyIncome:
        typeof parsed.monthlyIncome === "number" ? parsed.monthlyIncome : demoAccount.monthlyIncome,
      sandboxSynced: Boolean(parsed.sandboxSynced),
    };
  } catch {
    return null;
  }
}

function writeStoredLedger(userId: string | null | undefined, next: StoredLedgerData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { userId } }));
  } catch {
    // Ignore storage quota errors
  }
}

const SANDBOX_BANK_TRANSACTIONS: Transaction[] = [
  { id: "plaid-sbx-1", merchant: "Starbucks Campus Ctr", amount: 6.45, daysAgo: 0, bucket: "Food" },
  {
    id: "plaid-sbx-2",
    merchant: "Spotify Student",
    amount: 5.99,
    daysAgo: 1,
    bucket: "Subscriptions",
    isRecurring: true,
  },
  {
    id: "plaid-sbx-3",
    merchant: "Apple iCloud 200GB",
    amount: 2.99,
    daysAgo: 2,
    bucket: "Subscriptions",
    isRecurring: true,
  },
  { id: "plaid-sbx-4", merchant: "Target Groceries", amount: 36.8, daysAgo: 2, bucket: "Food" },
  {
    id: "plaid-sbx-5",
    merchant: "Campus Shuttle Pass",
    amount: 18.0,
    daysAgo: 3,
    bucket: "Transport",
  },
  {
    id: "plaid-sbx-6",
    merchant: "Chegg Study Pack",
    amount: 15.95,
    daysAgo: 4,
    bucket: "School",
    isRecurring: true,
  },
];

/** Auto-categorizes a merchant description into one of MoneyMate's student buckets. */
export function autoBucketMerchant(merchant: string): Bucket {
  const m = merchant.toLowerCase();
  if (/\b(rent|apartment|dorm|lease|electric|wifi|internet|phone|utility|utilities)\b/.test(m))
    return "Rent";
  if (
    /\b(spotify|netflix|hulu|apple|icloud|disney|youtube|prime|quizlet|chatgpt|subscription)\b/.test(
      m,
    )
  )
    return "Subscriptions";
  if (/\b(uber|lyft|bus|metro|gas|shell|chevron|parking|shuttle|train)\b/.test(m))
    return "Transport";
  if (/\b(book|bookstore|tuition|chegg|lab|course|print|school|campus)\b/.test(m)) return "School";
  if (/\b(movie|amc|cinema|concert|ticket|game|steam|bowling|bar|club)\b/.test(m)) return "Fun";
  return "Food";
}

/**
 * Per-user interactive financial state hook (persisted in localStorage per signed-in userId
 * and synced live across Dashboard and Coach without breaking Lovable's managed DB schema).
 */
export function useUserLedger(
  userId: string | null | undefined,
  savedBalances: number[],
  displayName: string,
) {
  const base = useMemo(() => {
    if (savedBalances.length === 0) {
      return {
        account: { ...demoAccount, name: displayName || demoAccount.name },
        isSample: true,
      };
    }
    const res = accountFor(savedBalances, displayName);
    return {
      account: {
        ...demoAccount,
        name: displayName || demoAccount.name,
        balance: res.account.balance,
      },
      isSample: false,
    };
  }, [savedBalances, displayName]);

  const [ledger, setLedger] = useState<StoredLedgerData>(() => {
    const existing = readStoredLedger(userId);
    return (
      existing ?? {
        bills: demoAccount.bills,
        transactions: demoAccount.transactions,
        goals: demoAccount.goals,
        monthlyIncome: demoAccount.monthlyIncome,
        sandboxSynced: false,
      }
    );
  });

  const [hasCustomEdits, setHasCustomEdits] = useState<boolean>(() =>
    Boolean(readStoredLedger(userId)),
  );

  useEffect(() => {
    const sync = () => {
      const stored = readStoredLedger(userId);
      if (stored) {
        setLedger(stored);
        setHasCustomEdits(true);
      } else {
        setLedger({
          bills: demoAccount.bills,
          transactions: demoAccount.transactions,
          goals: demoAccount.goals,
          monthlyIncome: demoAccount.monthlyIncome,
          sandboxSynced: false,
        });
        setHasCustomEdits(false);
      }
    };

    sync();
    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const updateLedger = useCallback(
    (updater: (prev: StoredLedgerData) => StoredLedgerData) => {
      setLedger((prev) => {
        const next = updater(prev);
        writeStoredLedger(userId, next);
        setHasCustomEdits(true);
        return next;
      });
    },
    [userId],
  );

  const addBill = useCallback(
    (bill: {
      name: string;
      amount: number;
      dueInDays: number;
      isRecurring?: boolean;
      category?: Bucket;
    }) => {
      updateLedger((prev) => ({
        ...prev,
        bills: [
          ...prev.bills,
          {
            id: `bill-${Date.now()}`,
            name: bill.name.trim(),
            amount: Math.round(Math.max(0.01, bill.amount) * 100) / 100,
            dueInDays: Math.max(0, Math.round(bill.dueInDays)),
            isPaid: false,
            isRecurring: Boolean(bill.isRecurring),
            category: bill.category ?? "Rent",
          },
        ],
      }));
    },
    [updateLedger],
  );

  const toggleBillPaid = useCallback(
    (billKey: string) => {
      updateLedger((prev) => ({
        ...prev,
        bills: prev.bills.map((b) =>
          (b.id ?? b.name) === billKey ? { ...b, isPaid: !b.isPaid } : b,
        ),
      }));
    },
    [updateLedger],
  );

  const deleteBill = useCallback(
    (billKey: string) => {
      updateLedger((prev) => ({
        ...prev,
        bills: prev.bills.filter((b) => (b.id ?? b.name) !== billKey),
      }));
    },
    [updateLedger],
  );

  const addTransaction = useCallback(
    (tx: { merchant: string; amount: number; bucket?: Bucket; isRecurring?: boolean }) => {
      const cleanMerchant = tx.merchant.trim();
      const bucket = tx.bucket ?? autoBucketMerchant(cleanMerchant);
      updateLedger((prev) => ({
        ...prev,
        transactions: [
          {
            id: `tx-${Date.now()}`,
            merchant: cleanMerchant,
            amount: Math.round(Math.max(0.01, tx.amount) * 100) / 100,
            daysAgo: 0,
            bucket,
            isRecurring: Boolean(tx.isRecurring || bucket === "Subscriptions"),
          },
          ...prev.transactions,
        ],
      }));
    },
    [updateLedger],
  );

  const deleteTransaction = useCallback(
    (txId: string) => {
      updateLedger((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== txId),
      }));
    },
    [updateLedger],
  );

  /** Imports Plaid Sandbox test transactions with duplicate prevention on `id`. */
  const syncSandboxTransactions = useCallback(() => {
    updateLedger((prev) => {
      const existingIds = new Set(prev.transactions.map((t) => t.id));
      const newOnes = SANDBOX_BANK_TRANSACTIONS.filter((t) => !existingIds.has(t.id));
      return {
        ...prev,
        transactions: [...newOnes, ...prev.transactions],
        sandboxSynced: true,
      };
    });
  }, [updateLedger]);

  /**
   * Applies real Plaid-synced transactions for the signed-in user:
   * replaces initial starter sample rows (`t1`..`t10`) so a Plaid demo user's own mock data
   * shows cleanly, while keeping any manual `tx-*` entries added by the user.
   */
  const applyPlaidTransactions = useCallback(
    (incoming: Transaction[]) => {
      if (incoming.length === 0) return;
      const demoIds = new Set(demoAccount.transactions.map((t) => t.id));
      updateLedger((prev) => {
        const incomingById = new Map(incoming.map((t) => [t.id, t]));
        const preservedManual = prev.transactions.filter(
          (t) => !demoIds.has(t.id) && !incomingById.has(t.id) && !t.id.startsWith("plaid-sbx-"),
        );
        const merged = [...incoming, ...preservedManual].sort((a, b) => a.daysAgo - b.daysAgo);
        return {
          ...prev,
          transactions: merged,
          sandboxSynced: true,
        };
      });
    },
    [updateLedger],
  );

  const addGoal = useCallback(
    (goal: { name: string; target: number; saved?: number }) => {
      updateLedger((prev) => ({
        ...prev,
        goals: [
          ...prev.goals,
          {
            id: `goal-${Date.now()}`,
            name: goal.name.trim(),
            saved: Math.round(Math.max(0, goal.saved ?? 0) * 100) / 100,
            target: Math.round(Math.max(1, goal.target) * 100) / 100,
          },
        ],
      }));
    },
    [updateLedger],
  );

  const contributeToGoal = useCallback(
    (goalKey: string, delta: number) => {
      updateLedger((prev) => ({
        ...prev,
        goals: prev.goals.map((g) =>
          (g.id ?? g.name) === goalKey
            ? { ...g, saved: Math.max(0, Math.round((g.saved + delta) * 100) / 100) }
            : g,
        ),
      }));
    },
    [updateLedger],
  );

  const deleteGoal = useCallback(
    (goalKey: string) => {
      updateLedger((prev) => ({
        ...prev,
        goals: prev.goals.filter((g) => (g.id ?? g.name) !== goalKey),
      }));
    },
    [updateLedger],
  );

  const resetSampleData = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(getStorageKey(userId));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { userId } }));
    }
  }, [userId]);

  const account: Account = useMemo(
    () => ({
      name: base.account.name,
      balance: base.account.balance,
      bills: ledger.bills,
      transactions: ledger.transactions,
      goals: ledger.goals,
      monthlyIncome: ledger.monthlyIncome,
    }),
    [base.account.name, base.account.balance, ledger],
  );

  return {
    account,
    isSampleBalance: base.isSample,
    hasCustomEdits,
    sandboxSynced: Boolean(ledger.sandboxSynced),
    addBill,
    toggleBillPaid,
    deleteBill,
    addTransaction,
    deleteTransaction,
    syncSandboxTransactions,
    applyPlaidTransactions,
    addGoal,
    contributeToGoal,
    deleteGoal,
    resetSampleData,
  };
}
