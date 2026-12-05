export type Bucket = "Rent" | "Food" | "Fun" | "Transport" | "Subscriptions" | "School";

export interface Bill {
  name: string;
  amount: number;
  dueInDays: number;
}

export interface Transaction {
  id: string;
  merchant: string;
  amount: number;
  daysAgo: number;
  bucket: Bucket;
}

export interface Goal {
  name: string;
  saved: number;
  target: number;
}

export interface Account {
  name: string;
  balance: number;
  bills: Bill[];
  transactions: Transaction[];
  goals: Goal[];
  monthlyIncome: number;
}

/** Bills due within this many days count against Safe to Spend. */
export const BILL_WINDOW_DAYS = 14;
export const LOW_BALANCE_THRESHOLD = 50;

export function upcomingBills(bills: Bill[], windowDays = BILL_WINDOW_DAYS): Bill[] {
  return bills
    .filter((b) => b.dueInDays >= 0 && b.dueInDays <= windowDays)
    .sort((a, b) => a.dueInDays - b.dueInDays);
}

/** Safe to Spend = balance minus bills due in the window. Can go negative. */
export function safeToSpend(balance: number, bills: Bill[], windowDays = BILL_WINDOW_DAYS): number {
  const due = upcomingBills(bills, windowDays).reduce((sum, b) => sum + b.amount, 0);
  return Math.round((balance - due) * 100) / 100;
}

export interface Alert {
  level: "danger" | "warning";
  title: string;
  detail: string;
}

export function buildAlerts(account: Account, threshold = LOW_BALANCE_THRESHOLD): Alert[] {
  const alerts: Alert[] = [];
  const safe = safeToSpend(account.balance, account.bills);
  if (safe < 0) {
    alerts.push({
      level: "danger",
      title: "You're short for your bills",
      detail: `Your upcoming bills are ${money(-safe)} more than you have.`,
    });
  } else if (safe < threshold) {
    alerts.push({
      level: "danger",
      title: "Running low",
      detail: `Only ${money(safe)} is safe to spend after bills.`,
    });
  }
  for (const bill of upcomingBills(account.bills, 3)) {
    alerts.push({
      level: "warning",
      title: `${bill.name} is due ${bill.dueInDays === 0 ? "today" : bill.dueInDays === 1 ? "tomorrow" : `in ${bill.dueInDays} days`}`,
      detail: `${money(bill.amount)} will leave your account.`,
    });
  }
  return alerts;
}

export function spendingByBucket(transactions: Transaction[], days = 7): { bucket: Bucket; total: number }[] {
  const totals = new Map<Bucket, number>();
  for (const t of transactions) {
    if (t.daysAgo < days) totals.set(t.bucket, (totals.get(t.bucket) ?? 0) + t.amount);
  }
  return [...totals.entries()]
    .map(([bucket, total]) => ({ bucket, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);
}

/** 50/30/20 starter plan: needs / wants / savings. */
export function starterBudget(monthlyIncome: number) {
  return {
    needs: Math.round(monthlyIncome * 0.5),
    wants: Math.round(monthlyIncome * 0.3),
    savings: Math.round(monthlyIncome * 0.2),
  };
}

export function money(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** Sample college-student account used until bank connection is set up. */
export const demoAccount: Account = {
  name: "Jordan",
  balance: 557.4,
  monthlyIncome: 1400,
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
  const bills = upcomingBills(a.bills)
    .map((b) => `${b.name} ${money(b.amount)} due in ${b.dueInDays} day(s)`)
    .join("; ");
  const week = spendingByBucket(a.transactions)
    .map((s) => `${s.bucket} ${money(s.total)}`)
    .join("; ");
  const tx = a.transactions
    .map((t) => `${t.merchant} ${money(t.amount)} (${t.bucket}, ${t.daysAgo} day(s) ago)`)
    .join("; ");
  const goals = a.goals.map((g) => `${g.name}: ${money(g.saved)} of ${money(g.target)}`).join("; ");
  return [
    `Bank balance: ${money(a.balance)}`,
    `Bills due in next ${BILL_WINDOW_DAYS} days: ${bills || "none"}`,
    `Safe to Spend (balance minus those bills): ${money(safeToSpend(a.balance, a.bills))}`,
    `Spending last 7 days by bucket: ${week}`,
    `Recent transactions: ${tx}`,
    `Savings goals: ${goals}`,
  ].join("\n");
}

/**
 * The account the app shows: the user's saved bank accounts when they have any
 * (balance = sum of their balances), otherwise the sample account.
 */
export function accountFor(
  savedBalances: number[],
  name: string,
): { account: Account; isSample: boolean } {
  if (savedBalances.length === 0) return { account: { ...demoAccount, name: name || demoAccount.name }, isSample: true };
  const balance = Math.round(savedBalances.reduce((s, b) => s + b, 0) * 100) / 100;
  return { account: { ...demoAccount, name: name || demoAccount.name, balance }, isSample: false };
}
