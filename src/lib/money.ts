import { daysBetween, shiftDate, todayDate } from "./dates";

export type Bucket = "Rent" | "Food" | "Fun" | "Transport" | "Subscriptions" | "School";

export interface Bill {
  name: string;
  amount: number;
  dueInDays: number;
  dueDate?: string;
}

export interface Transaction {
  id: string;
  merchant: string;
  amount: number;
  daysAgo: number;
  bucket: Bucket;
  date?: string;
}

export interface Goal {
  name: string;
  saved: number;
  target: number;
}

export interface Budget {
  id: string;
  name: string;
  monthly_income: number;
  needs: number;
  wants: number;
  savings: number;
  is_primary: boolean;
  is_test: boolean;
}

export function primaryBudget(budgets: Budget[]): Budget | null {
  return budgets.find((budget) => budget.is_primary) ?? null;
}

export function budgetRemaining(budget: Pick<Budget, "monthly_income" | "needs" | "wants" | "savings">): number {
  return Math.round((budget.monthly_income - budget.needs - budget.wants - budget.savings) * 100) / 100;
}

export function validateBudget(budget: Pick<Budget, "name" | "monthly_income" | "needs" | "wants" | "savings">): string | null {
  if (!budget.name.trim() || budget.name.trim().length > 100) return "Enter a budget name of 100 characters or fewer.";
  if ([budget.monthly_income, budget.needs, budget.wants, budget.savings].some((amount) => !Number.isFinite(amount) || amount < 0)) return "Enter valid amounts of zero or more.";
  if (budgetRemaining(budget) < 0) return "Needs, wants, and savings cannot total more than monthly income.";
  return null;
}

export interface Account {
  name: string;
  balance: number;
  bills: Bill[];
  transactions: Transaction[];
  goals: Goal[];
  monthlyIncome: number;
  safetyBuffer?: number;
  currency?: string;
  timezone?: string;
  budget?: Budget | null;
}

/** Bills due within this many days count against Safe to Spend. */
export const BILL_WINDOW_DAYS = 14;
export const LOW_BALANCE_THRESHOLD = 50;

export function upcomingBills(bills: Bill[], windowDays = BILL_WINDOW_DAYS): Bill[] {
  return bills
    .filter((b) => b.dueInDays >= 0 && b.dueInDays <= windowDays)
    .sort((a, b) => a.dueInDays - b.dueInDays);
}

/** Safe to Spend = balance minus upcoming bills and the user's safety buffer. */
export function safeToSpend(
  balance: number,
  bills: Bill[],
  safetyBuffer = LOW_BALANCE_THRESHOLD,
  windowDays = BILL_WINDOW_DAYS,
): number {
  const due = upcomingBills(bills, windowDays).reduce((sum, b) => sum + b.amount, 0);
  return Math.round((balance - due - safetyBuffer) * 100) / 100;
}

export interface Alert {
  level: "danger" | "warning";
  title: string;
  detail: string;
}

export function buildAlerts(account: Account, threshold = account.safetyBuffer ?? LOW_BALANCE_THRESHOLD): Alert[] {
  const alerts: Alert[] = [];
  const currency = account.currency ?? "USD";
  const afterBills = safeToSpend(account.balance, account.bills, 0);
  if (afterBills < 0) {
    alerts.push({
      level: "danger",
      title: "You're short for your bills",
      detail: `Your upcoming bills are ${money(-afterBills, currency)} more than you have.`,
    });
  } else if (afterBills < threshold) {
    alerts.push({
      level: "danger",
      title: "Running low",
      detail: `Only ${money(afterBills, currency)} is left after bills, below your ${money(threshold, currency)} safety buffer.`,
    });
  }
  for (const bill of upcomingBills(account.bills, 3)) {
    alerts.push({
      level: "warning",
      title: `${bill.name} is due ${bill.dueInDays === 0 ? "today" : bill.dueInDays === 1 ? "tomorrow" : `in ${bill.dueInDays} days`}`,
      detail: `${money(bill.amount, currency)} will leave your account.`,
    });
  }
  return alerts;
}

export function spendingByBucket(transactions: Transaction[], days = 7): { bucket: Bucket; total: number }[] {
  const totals = new Map<Bucket, number>();
  for (const t of transactions) {
    if (t.daysAgo >= 0 && t.daysAgo < days) totals.set(t.bucket, (totals.get(t.bucket) ?? 0) + t.amount);
  }
  return [...totals.entries()]
    .map(([bucket, total]) => ({ bucket, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);
}

/** 50/30/20 starter plan: needs / wants / savings. */
export function starterBudget(monthlyIncome: number) {
  const needs = Math.round(monthlyIncome * 50) / 100;
  const wants = Math.round(monthlyIncome * 30) / 100;
  return {
    needs,
    wants,
    savings: Math.round((monthlyIncome - needs - wants) * 100) / 100,
  };
}

/** Money as it is shown: always two decimal digits, e.g. $0.90 not $0.9. */
export function money(n: number, currency = "USD"): string {
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  try {
    return n.toLocaleString("en-US", { style: "currency", currency, ...digits });
  } catch {
    return n.toLocaleString("en-US", { style: "currency", currency: "USD", ...digits });
  }
}

/**
 * An amount as it should appear inside an editing field: always two decimal
 * digits, so 90 cents reads as 0.90 rather than 0.9.
 */
export function amountInput(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : "";
}

/** Sample college-student account used until bank connection is set up. */
export const demoAccount: Account = {
  name: "Jordan",
  balance: 557.4,
  monthlyIncome: 1400,
  safetyBuffer: LOW_BALANCE_THRESHOLD,
  currency: "USD",
  timezone: "America/New_York",
  bills: [
    { name: "Rent", amount: 480, dueInDays: 1 },
    { name: "Phone bill", amount: 45, dueInDays: 9 },
    { name: "Spotify", amount: 5.99, dueInDays: 20 },
  ],
  transactions: [
    { id: "t1", merchant: "Campus Coffee", amount: 5.75, daysAgo: 0, bucket: "Food" },
    { id: "t2", merchant: "Chipotle", amount: 12.4, daysAgo: 1, bucket: "Food" },
    { id: "t3", merchant: "Uber", amount: 14.2, daysAgo: 1, bucket: "Transport" },
    { id: "t4", merchant: "Netflix", amount: 15.49, daysAgo: 2, bucket: "Subscriptions" },
    { id: "t5", merchant: "AMC Theaters", amount: 18.0, daysAgo: 3, bucket: "Fun" },
    { id: "t6", merchant: "Trader Joe's", amount: 42.18, daysAgo: 4, bucket: "Food" },
    { id: "t7", merchant: "Campus Bookstore", amount: 34.99, daysAgo: 5, bucket: "School" },
    { id: "t8", merchant: "Campus Coffee", amount: 5.75, daysAgo: 6, bucket: "Food" },
    { id: "t9", merchant: "DoorDash", amount: 23.6, daysAgo: 6, bucket: "Food" },
    { id: "t10", merchant: "Steam", amount: 19.99, daysAgo: 9, bucket: "Fun" },
  ],
  goals: [
    { name: "Rainy Day Fund", saved: 185, target: 300 },
    { name: "Spring Break", saved: 60, target: 250 },
  ],
};

/** Plain-text summary of the account, given to the AI coach as context. */
export function accountContext(a: Account): string {
  const currency = a.currency ?? "USD";
  const buffer = a.safetyBuffer ?? LOW_BALANCE_THRESHOLD;
  const bills = upcomingBills(a.bills)
    .map((b) => `${b.name} ${money(b.amount, currency)} due in ${b.dueInDays} day(s)`)
    .join("; ");
  const week = spendingByBucket(a.transactions)
    .map((s) => `${s.bucket} ${money(s.total, currency)}`)
    .join("; ");
  const tx = a.transactions
    .map((t) => `${t.merchant} ${money(t.amount, currency)} (${t.bucket}, ${t.daysAgo} day(s) ago)`)
    .join("; ");
  const goals = a.goals.map((g) => `${g.name}: ${money(g.saved, currency)} of ${money(g.target, currency)}`).join("; ");
  return [
    `Bank balance excluding savings accounts: ${money(a.balance, currency)}`,
    `Bills due in next ${BILL_WINDOW_DAYS} days: ${bills || "none"}`,
    `Safety buffer: ${money(buffer, currency)}`,
    `Safe to Spend (balance minus those bills and the safety buffer): ${money(safeToSpend(a.balance, a.bills, buffer), currency)}`,
    `Display currency: ${currency}`,
    `Timezone: ${a.timezone ?? "America/New_York"}`,
    `Spending last 7 days by bucket: ${week}`,
    `Recent transactions: ${tx}`,
    `Savings goals: ${goals}`,
    a.budget ? `Primary budget: ${a.budget.name}; monthly income ${money(a.budget.monthly_income, currency)}; needs ${money(a.budget.needs, currency)}; wants ${money(a.budget.wants, currency)}; savings ${money(a.budget.savings, currency)}` : "Primary budget: none",
  ].join("\n");
}

export interface AccountPreferences {
  budget?: Budget | null;
  safetyBuffer?: number;
  currency?: string;
  timezone?: string;
  goals?: Goal[];
  bills?: Bill[];
  transactions?: Transaction[];
  monthlyIncome?: number;
  isTestData?: boolean;
}

/** Convert saved financial rows to the same data used by the dashboard and coach. */
export function financialPreferences(rows: { id: string; kind: string; name: string; amount: number; day_offset: number; bucket: string; is_test: boolean; entry_date?: string | null }[], today = todayDate()) {
  const buckets: Bucket[] = ["Rent", "Food", "Fun", "Transport", "Subscriptions", "School"];
  return {
    bills: rows.filter((r) => r.kind === "bill").map((r) => {
      const dueDate = r.entry_date ?? shiftDate(today, r.day_offset);
      return { name: r.name, amount: Number(r.amount), dueDate, dueInDays: daysBetween(today, dueDate) };
    }),
    transactions: rows.filter((r) => r.kind === "transaction").map((r): Transaction => ({
      id: r.id, merchant: r.name, amount: Number(r.amount), date: r.entry_date ?? shiftDate(today, -r.day_offset), daysAgo: daysBetween(r.entry_date ?? shiftDate(today, -r.day_offset), today),
      bucket: buckets.find((b) => b === r.bucket) ?? "Food",
    })),
    monthlyIncome: rows.filter((r) => r.kind === "income").reduce((sum, r) => sum + Number(r.amount), 0),
    isTestData: rows.some((r) => r.is_test),
  };
}

/** Saved financial data only: clearing all rows never restores samples. */
export function accountFor(
  savedAccounts: { balance: number; account_type: string; is_test?: boolean }[],
  name: string,
  preferences: AccountPreferences = {},
): { account: Account; isSample: boolean } {
  const balance = Math.round(savedAccounts.reduce((sum, a) => a.account_type === "savings" ? sum : sum + a.balance, 0) * 100) / 100;
  return {
    account: {
      name: name || "friend", balance,
      safetyBuffer: preferences.safetyBuffer ?? LOW_BALANCE_THRESHOLD,
      currency: preferences.currency ?? "USD", timezone: preferences.timezone ?? "America/New_York",
      goals: preferences.goals ?? [], bills: preferences.bills ?? [],
      transactions: preferences.transactions ?? [], monthlyIncome: preferences.monthlyIncome ?? 0,
      budget: preferences.budget ?? null,
    },
    isSample: preferences.isTestData === true || savedAccounts.some((a) => a.is_test === true),
  };
}
