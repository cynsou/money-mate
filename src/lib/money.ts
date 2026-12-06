import { daysBetween, shiftDate, todayDate } from "./dates";

export type Bucket = "Rent" | "Food" | "Fun" | "Transport" | "Subscriptions" | "School";

export type RiskColor = "green" | "yellow" | "red";
export type RiskLevel = "healthy" | "caution" | "critical";

export interface Bill {
  id?: string | undefined;
  name: string;
  amount: number;
  dueInDays: number;
  dueDate?: string;
  isPaid?: boolean | undefined;
  isRecurring?: boolean | undefined;
  category?: Bucket | undefined;
}

export interface Transaction {
  id: string;
  merchant: string;
  amount: number;
  daysAgo: number;
  bucket: Bucket;
  date?: string;
  isRecurring?: boolean | undefined;
}

export interface Goal {
  id?: string | undefined;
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

function toCents(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function fromCents(c: number): number {
  return Math.round(c) / 100;
}

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function upcomingBills(bills: Bill[], windowDays = BILL_WINDOW_DAYS): Bill[] {
  return (bills ?? [])
    .filter((b) => !b.isPaid && b.dueInDays >= 0 && b.dueInDays <= windowDays)
    .sort((a, b) => a.dueInDays - b.dueInDays);
}


/** Safe to Spend = balance minus unpaid bills due in the window and safety buffer. Can go negative. */
export function safeToSpend(
  balance: number,
  bills: Bill[],
  safetyBuffer = LOW_BALANCE_THRESHOLD,
  windowDays = BILL_WINDOW_DAYS,
): number {
  const dueCents = upcomingBills(bills, windowDays).reduce((sum, b) => sum + toCents(b.amount), 0);
  return fromCents(toCents(balance) - dueCents - toCents(safetyBuffer));
}

export interface SubscriptionItem {
  name: string;
  monthlyAmount: number;
  yearlyAmount: number;
  source: "bill" | "transaction";
}

const KNOWN_SUB_MERCHANTS = /\b(spotify|netflix|hulu|apple|icloud|disney|youtube|prime|chegg|quizlet|chatgpt|gym|planet fitness)\b/i;

/** Detects active recurring subscriptions from both bills and recent transactions (deduplicated). */
export function detectSubscriptions(account: Account): {
  items: SubscriptionItem[];
  monthlyTotal: number;
  yearlyTotal: number;
} {
  const seen = new Map<string, SubscriptionItem>();

  for (const b of account.bills ?? []) {
    if (b.category === "Subscriptions" || KNOWN_SUB_MERCHANTS.test(b.name)) {
      const key = normKey(b.name);
      if (!seen.has(key)) {
        seen.set(key, {
          name: b.name,
          monthlyAmount: fromCents(toCents(b.amount)),
          yearlyAmount: fromCents(toCents(b.amount) * 12),
          source: "bill",
        });
      }
    }
  }

  for (const t of account.transactions ?? []) {
    if (t.bucket === "Subscriptions" || t.isRecurring || KNOWN_SUB_MERCHANTS.test(t.merchant)) {
      const key = normKey(t.merchant);
      if (!seen.has(key)) {
        seen.set(key, {
          name: t.merchant,
          monthlyAmount: fromCents(toCents(t.amount)),
          yearlyAmount: fromCents(toCents(t.amount) * 12),
          source: "transaction",
        });
      }
    }
  }

  const items = [...seen.values()].sort((a, b) => b.monthlyAmount - a.monthlyAmount);
  const monthlyCents = items.reduce((s, i) => s + toCents(i.monthlyAmount), 0);
  return {
    items,
    monthlyTotal: fromCents(monthlyCents),
    yearlyTotal: fromCents(monthlyCents * 12),
  };
}

export interface SafeToSpendSummary {
  currentBalance: number;
  unpaidBillsTotal: number;
  recurringTotal: number;
  totalReserved: number;
  safeToSpend: number;
  shortfall: number;
  riskColor: RiskColor;
  riskLevel: RiskLevel;
  riskLabel: "Healthy" | "Caution" | "At Risk";
  message: string;
}

/**
 * Full Safe-To-Spend Engine combining Current Balance, Unpaid Bills, and Recurring Subscriptions
 * with Green (>$100), Yellow ($0-$100), and Red (<$0) risk states.
 */
export function calculateSafeToSpendSummary(
  account: Account,
  options?: { balanceOverride?: number; includeRecurringTransactions?: boolean; windowDays?: number },
): SafeToSpendSummary {
  const windowDays = options?.windowDays ?? BILL_WINDOW_DAYS;
  const currentBalanceCents = toCents(options?.balanceOverride ?? account.balance);

  const dueBills = upcomingBills(account.bills, windowDays);
  const unpaidBillsCents = dueBills.reduce((s, b) => s + Math.max(0, toCents(b.amount)), 0);

  const billNames = new Set((account.bills ?? []).map((b) => normKey(b.name)));
  let recurringCents = 0;

  if (options?.includeRecurringTransactions !== false) {
    for (const tx of account.transactions ?? []) {
      if (!tx.isRecurring) continue;
      if (billNames.has(normKey(tx.merchant))) continue;
      recurringCents += Math.max(0, toCents(tx.amount));
    }
  }

  const totalReservedCents = unpaidBillsCents + recurringCents;
  const safeCents = currentBalanceCents - totalReservedCents;
  const safeVal = fromCents(safeCents);

  let riskColor: RiskColor;
  let riskLevel: RiskLevel;
  let riskLabel: SafeToSpendSummary["riskLabel"];
  let message: string;

  if (safeCents < 0) {
    riskColor = "red";
    riskLevel = "critical";
    riskLabel = "At Risk";
    message = `Upcoming obligations exceed your balance by ${money(Math.abs(safeVal))}. Hold off on extra spending until payday.`;
  } else if (safeCents <= 10_000) {
    riskColor = "yellow";
    riskLevel = "caution";
    riskLabel = "Caution";
    message = `Tight cushion (${money(safeVal)} left after ${money(fromCents(totalReservedCents))} in upcoming obligations). Stick to essentials!`;
  } else {
    riskColor = "green";
    riskLevel = "healthy";
    riskLabel = "Healthy";
    message = `Bills coming up (${money(fromCents(totalReservedCents))}) are covered with ${money(safeVal)} safe to spend.`;
  }

  return {
    currentBalance: fromCents(currentBalanceCents),
    unpaidBillsTotal: fromCents(unpaidBillsCents),
    recurringTotal: fromCents(recurringCents),
    totalReserved: fromCents(totalReservedCents),
    safeToSpend: safeVal,
    shortfall: safeCents < 0 ? Math.abs(safeVal) : 0,
    riskColor,
    riskLevel,
    riskLabel,
    message,
  };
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

export interface ForecastEvent {
  label: string;
  amount: number;
  kind: "income" | "bill" | "subscription";
}

export interface ForecastDay {
  dayOffset: number;
  dateLabel: string;
  weekdayLabel: string;
  events: ForecastEvent[];
  projectedBalance: number;
  status: "green" | "yellow" | "red" | "neutral";
  riskReason?: string | undefined;
}

/**
 * Generates a 14-day Money Forecast Calendar showing:
 *   - Green events: Paychecks / expected deposits
 *   - Yellow events: Bills & recurring subscriptions
 *   - Red days: Low-balance (<$50) or overdraft (<$0) risk days with contributors
 */
export function buildForecastCalendar(
  account: Account,
  days = 14,
  today = new Date(),
): {
  days: ForecastDay[];
  lowestBalance: number;
  lowestDayLabel: string;
  riskDaysCount: number;
} {
  let runningCents = toCents(account.balance);
  const biweeklyPayCents =
    account.monthlyIncome > 0 ? toCents(Math.round((account.monthlyIncome / 2) * 100) / 100) : 0;

  const calendarDays: ForecastDay[] = [];
  const contributorsSoFar: string[] = [];
  let lowestCents = runningCents;
  let lowestDayLabel = "Today";
  let riskDaysCount = 0;

  for (let offset = 0; offset < days; offset++) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const dateLabel = dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const weekdayLabel = dt.toLocaleDateString("en-US", { weekday: "short" });
    const events: ForecastEvent[] = [];

    // Scheduled biweekly paycheck on day 7 (e.g. campus / biweekly payday)
    if (offset === 7 && biweeklyPayCents > 0) {
      runningCents += biweeklyPayCents;
      events.push({
        label: "Paycheck",
        amount: fromCents(biweeklyPayCents),
        kind: "income",
      });
    }

    // Unpaid bills landing on this offset
    for (const b of account.bills ?? []) {
      if (b.isPaid || b.dueInDays !== offset) continue;
      const amtCents = Math.max(0, toCents(b.amount));
      runningCents -= amtCents;
      const isSub = b.category === "Subscriptions" || KNOWN_SUB_MERCHANTS.test(b.name);
      events.push({
        label: b.name,
        amount: -fromCents(amtCents),
        kind: isSub ? "subscription" : "bill",
      });
      contributorsSoFar.push(`${b.name} (${money(b.amount)})`);
    }

    const projectedBalance = fromCents(runningCents);
    if (runningCents < lowestCents) {
      lowestCents = runningCents;
      lowestDayLabel = offset === 0 ? "Today" : dateLabel;
    }

    let status: ForecastDay["status"] = "neutral";
    let riskReason: string | undefined;

    if (runningCents < 0) {
      status = "red";
      riskDaysCount++;
      riskReason = `Overdraft risk (${money(projectedBalance)}). Contributors: ${contributorsSoFar.slice(-3).join(", ") || "upcoming bills"}.`;
    } else if (runningCents < toCents(LOW_BALANCE_THRESHOLD)) {
      status = "red";
      riskDaysCount++;
      riskReason = `Low balance risk (${money(projectedBalance)} left). Contributors: ${contributorsSoFar.slice(-3).join(", ") || "upcoming bills"}.`;
    } else if (events.some((e) => e.kind === "income")) {
      status = "green";
    } else if (events.length > 0) {
      status = "yellow";
    }

    calendarDays.push({
      dayOffset: offset,
      dateLabel: offset === 0 ? "Today" : dateLabel,
      weekdayLabel,
      events,
      projectedBalance,
      status,
      riskReason,
    });
  }

  return {
    days: calendarDays,
    lowestBalance: fromCents(lowestCents),
    lowestDayLabel,
    riskDaysCount,
  };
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
    { id: "b1", name: "Rent", amount: 480, dueInDays: 1, isPaid: false, isRecurring: true, category: "Rent" },
    { id: "b2", name: "Phone bill", amount: 45, dueInDays: 9, isPaid: false, isRecurring: true, category: "Rent" },
    { id: "b3", name: "Spotify", amount: 5.99, dueInDays: 20, isPaid: false, isRecurring: true, category: "Subscriptions" },
  ],
  transactions: [
    { id: "t1", merchant: "Campus Coffee", amount: 5.75, daysAgo: 0, bucket: "Food" },
    { id: "t2", merchant: "Chipotle", amount: 12.4, daysAgo: 1, bucket: "Food" },
    { id: "t3", merchant: "Uber", amount: 14.2, daysAgo: 1, bucket: "Transport" },
    { id: "t4", merchant: "Netflix", amount: 15.49, daysAgo: 2, bucket: "Subscriptions", isRecurring: true },
    { id: "t5", merchant: "AMC Theaters", amount: 18.0, daysAgo: 3, bucket: "Fun" },
    { id: "t6", merchant: "Trader Joe's", amount: 42.18, daysAgo: 4, bucket: "Food" },
    { id: "t7", merchant: "Campus Bookstore", amount: 34.99, daysAgo: 5, bucket: "School" },
    { id: "t8", merchant: "Campus Coffee", amount: 5.75, daysAgo: 6, bucket: "Food" },
    { id: "t9", merchant: "DoorDash", amount: 23.6, daysAgo: 6, bucket: "Food" },
    { id: "t10", merchant: "Steam", amount: 19.99, daysAgo: 9, bucket: "Fun" },
  ],
  goals: [
    { id: "g1", name: "Rainy Day Fund", saved: 185, target: 300 },
    { id: "g2", name: "Spring Break", saved: 60, target: 250 },
  ],
};

/** Plain-text summary of the account, given to the AI coach as context. */
export function accountContext(a: Account): string {
  const currency = a.currency ?? "USD";
  const buffer = a.safetyBuffer ?? LOW_BALANCE_THRESHOLD;
  const sts = calculateSafeToSpendSummary(a);
  const bills = upcomingBills(a.bills)
    .map((b) => `${b.name} ${money(b.amount, currency)} due in ${b.dueInDays} day(s)`)
    .join("; ");
  const week = spendingByBucket(a.transactions)
    .map((s) => `${s.bucket} ${money(s.total, currency)}`)
    .join("; ");
  const tx = a.transactions
    .slice(0, 15)
    .map((t) => `${t.merchant} ${money(t.amount, currency)} (${t.bucket}, ${t.daysAgo} day(s) ago)`)
    .join("; ");
  const goals = a.goals.map((g) => `${g.name}: ${money(g.saved)} of ${money(g.target, currency)}`).join("; ");
  const subs = detectSubscriptions(a);
  const subsText = subs.items.length
    ? `${subs.items.map((s) => `${s.name} ${money(s.monthlyAmount)}/mo`).join(", ")} (Total: ${money(subs.monthlyTotal)}/mo, ${money(subs.yearlyTotal)}/yr)`
    : "none detected";
  const starter = starterBudget(a.monthlyIncome);

  return [
    `Bank balance excluding savings accounts: ${money(a.balance, currency)}`,
    `Bills due in next ${BILL_WINDOW_DAYS} days: ${bills || "none"}`,
    `Recurring subscriptions not yet billed: ${money(sts.recurringTotal, currency)}`,
    `Safety buffer: ${money(buffer, currency)}`,
    `Safe to Spend (balance minus upcoming bills, recurring subscriptions, and the safety buffer): ${money(sts.safeToSpend, currency)} (Risk state: ${sts.riskColor.toUpperCase()} - ${sts.riskLabel})`,
    `Display currency: ${currency}`,
    `Timezone: ${a.timezone ?? "America/New_York"}`,
    `Monthly income: ${money(a.monthlyIncome, currency)}`,
    a.budget
      ? `Primary budget: ${a.budget.name}; monthly income ${money(a.budget.monthly_income, currency)}; needs ${money(a.budget.needs, currency)}; wants ${money(a.budget.wants, currency)}; savings ${money(a.budget.savings, currency)}`
      : `Starter budget (50/30/20, no saved budget yet): Needs ${money(starter.needs, currency)}, Wants ${money(starter.wants, currency)}, Savings ${money(starter.savings, currency)}`,
    `Spending last 7 days by bucket: ${week || "none"}`,
    `Active subscriptions: ${subsText}`,
    `Recent transactions: ${tx || "none"}`,
    `Savings goals: ${goals || "none"}`,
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
  savedAccounts: Array<number | { balance: number; account_type: string; is_test?: boolean }>,
  name: string,
  preferences: AccountPreferences = {},
): { account: Account; isSample: boolean } {
  const objs = savedAccounts.map((a) =>
    typeof a === "number" ? { balance: a, account_type: "checking", is_test: false } : a,
  );
  const balance =
    Math.round(
      objs.reduce((sum, a) => (a.account_type === "savings" ? sum : sum + a.balance), 0) * 100,
    ) / 100;
  return {
    account: {
      name: name || "friend",
      balance,
      safetyBuffer: preferences.safetyBuffer ?? LOW_BALANCE_THRESHOLD,
      currency: preferences.currency ?? "USD",
      timezone: preferences.timezone ?? "America/New_York",
      goals: preferences.goals ?? [],
      bills: preferences.bills ?? [],
      transactions: preferences.transactions ?? [],
      monthlyIncome: preferences.monthlyIncome ?? 0,
      budget: preferences.budget ?? null,
    },
    isSample: preferences.isTestData === true || objs.some((a) => a.is_test === true),
  };
}
