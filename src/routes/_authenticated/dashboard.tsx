import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { bankAccountsQuery, profileQuery, savingsGoalsQuery, financialEntriesQuery, budgetsQuery } from "../../lib/accounts";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CalendarClock, Sparkles, MessageCircle } from "lucide-react";
import {
  accountFor,
  buildAlerts,
  money,
  safeToSpend,
  spendingByBucket,
  primaryBudget,
  upcomingBills,
} from "../../lib/money";
import { getWeeklyRecap } from "../../lib/coach.functions";
import { displayDate } from "../../lib/dates";

export const Route = createFileRoute("/_authenticated/dashboard")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
      context.queryClient.ensureQueryData(savingsGoalsQuery),
      context.queryClient.ensureQueryData(financialEntriesQuery),
      context.queryClient.ensureQueryData(budgetsQuery),
    ]),
  head: () => ({
    meta: [
      { title: "MoneyMate — Your Safe to Spend" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "See what's safe to spend after bills, in one big number." },
      { property: "og:title", content: "MoneyMate — Your Safe to Spend" },
      { property: "og:description", content: "See what's safe to spend after bills, in one big number." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: goals } = useSuspenseQuery(savingsGoalsQuery);
  const { data: financial } = useSuspenseQuery(financialEntriesQuery);
  const { data: budgets } = useSuspenseQuery(budgetsQuery);
  const budget = primaryBudget(budgets);
  const { account: a, isSample } = accountFor(accounts, profile?.displayName ?? "", {
    safetyBuffer: profile?.safetyBuffer ?? 50,
    currency: profile?.currency ?? "USD",
    timezone: profile?.timezone ?? "America/New_York",
    ...financial,
    goals,
    budget,
  });
  const fmt = (amount: number) => money(amount, a.currency);
  const savingsAccounts = accounts.filter((account) => account.account_type === "savings");
  const safe = safeToSpend(a.balance, a.bills, a.safetyBuffer);
  const bills = upcomingBills(a.bills);
  const alerts = buildAlerts(a);
  const week = spendingByBucket(a.transactions);
  const weekTotal = week.reduce((s, w) => s + w.total, 0);
  const recapFn = useServerFn(getWeeklyRecap);
  const recap = useMutation({ mutationFn: () => recapFn() });

  return (
    <main className="mx-auto max-w-5xl px-5 pb-20">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-bold">Hey {a.name} 👋</h2>
        {isSample ? (
          <Link to="/settings" className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            Includes test data · manage it in Settings →
          </Link>
        ) : (
          <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
            Balance from {accounts.length} bank account{accounts.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      <section aria-label="Safe to Spend" className="relative h-91 overflow-hidden rounded-[2rem] bg-primary p-8 text-primary-foreground sm:h-98 sm:p-12">
        <div className="absolute -right-16 -top-16 hidden size-64 rounded-full bg-lime opacity-90 sm:block" aria-hidden />
        <div className="relative">
          <p className="text-sm font-medium uppercase tracking-widest opacity-80">Safe to spend</p>
          <h1 className="mt-2 break-words font-display text-5xl font-extrabold sm:text-7xl lg:text-8xl">{fmt(safe)}</h1>
          <p className="mt-4 max-w-md text-sm opacity-90 sm:max-lg:max-w-[55%] sm:text-lg">
            You have {fmt(a.balance)} outside savings. After bills in the next two weeks and your {fmt(a.safetyBuffer ?? 50)} safety buffer, this is what's left.
          </p>
        </div>
          <Link
            to="/coach"
            className="absolute bottom-8 left-8 inline-flex items-center gap-2 rounded-full bg-lime px-3 py-3 text-xs font-semibold text-primary transition-transform hover:scale-[1.03] sm:bottom-12 sm:left-12 sm:px-5 sm:text-base"
          >
            <MessageCircle className="size-4" /> Can I afford it?
          </Link>
        <aside aria-label="Savings accounts excluded from Safe to Spend" className="absolute bottom-8 right-8 flex max-h-36 w-max max-w-36 flex-col rounded-lg border border-primary-foreground/40 bg-savings-surface px-2 py-2 text-xs sm:bottom-12 sm:right-12 sm:max-w-[32%] sm:px-4 sm:py-3">
          <h2 className="font-semibold sm:text-sm">Savings Accounts</h2>
          <p className="mt-1 opacity-80">Not included in Safe to Spend.</p>
          {savingsAccounts.length > 0 ? (
            <ul className="mt-2 min-h-0 overflow-y-auto divide-y divide-primary-foreground/20">
              {savingsAccounts.map((account) => (
                <li key={account.id} className="flex flex-wrap justify-between gap-x-2 gap-y-1 py-2">
                  <span className="min-w-0 break-words">{account.nickname || account.bank_name}</span>
                  <span className="font-semibold tabular-nums">{fmt(account.balance)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 opacity-80">No savings accounts.</p>}
        </aside>
      </section>

      {alerts.length > 0 && (
        <section className="mt-6 space-y-3" aria-label="Watch out">
          {alerts.map((al) => (
            <div
              key={al.title}
              className={`flex items-start gap-3 rounded-2xl p-4 ${al.level === "danger" ? "bg-destructive text-destructive-foreground" : "bg-warning text-warning-foreground"}`}
            >
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Watch out! {al.title}</p>
                <p className="text-sm opacity-90">{al.detail}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card title="Coming up" icon={<CalendarClock className="size-5" />}>
          {bills.length === 0 && <p className="text-muted-foreground">No upcoming bills.</p>}
          <ul className="divide-y divide-border">
            {bills.map((b) => (
              <li key={b.name} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium">{b.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {b.dueDate && <><time dateTime={b.dueDate}>{displayDate(b.dueDate)}</time> · </>}
                    {b.dueInDays === 0 ? "Due today" : b.dueInDays === 1 ? "Due tomorrow" : `In ${b.dueInDays} days`}
                  </p>
                </div>
                <span className="font-semibold">{fmt(b.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Where it went this week">
          <p className="mb-4 font-display text-3xl font-bold">{fmt(weekTotal)}</p>
          <ul className="space-y-3">
            {week.map((w) => (
              <li key={w.bucket}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{w.bucket}</span>
                  <span>{fmt(w.total)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-accent" style={{ width: `${(w.total / weekTotal) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Weekly recap" icon={<Sparkles className="size-5" />}>
          {recap.data?.reply ? (
            <p className="leading-relaxed">{recap.data.reply}</p>
          ) : recap.data?.error ? (
            <p className="text-destructive">{recap.data.error}</p>
          ) : (
            <p className="text-muted-foreground">Your week in 10 seconds, written by your AI money buddy.</p>
          )}
          <button
            onClick={() => recap.mutate()}
            disabled={recap.isPending}
            className="mt-4 rounded-full bg-secondary px-5 py-2.5 text-sm font-semibold text-secondary-foreground disabled:opacity-60"
          >
            {recap.isPending ? "Writing your recap…" : recap.data ? "Refresh recap" : "Get my recap"}
          </button>
        </Card>

        <Card title="Savings goals">
          {a.goals.length === 0 && <p className="text-muted-foreground">No savings goals yet. <Link to="/settings" className="font-medium text-primary underline">Add a goal in Settings</Link>.</p>}
          <ul className="space-y-4">
            {a.goals.map((g) => {
              const pct = Math.min(100, Math.round((g.saved / g.target) * 100));
              return (
                <li key={g.name}>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
                    <span className="min-w-0 break-words font-medium">{g.name}</span>
                    <span className="text-muted-foreground">
                      {fmt(g.saved)} of {fmt(g.target)}
                    </span>
                  </div>
                  <div className="mt-1 h-3 rounded-full bg-muted">
                    <div className="h-3 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title="Your starter budget" className="md:col-span-2">
          {budget ? <>
          <p className="mb-4 break-words text-sm text-muted-foreground">{budget.name} · Primary{budget.is_test ? " · Test data" : ""} · {fmt(budget.monthly_income)} a month.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <BudgetTile label="Needs" sub="Rent, bills, groceries" amount={budget.needs} currency={a.currency ?? "USD"} cls="bg-primary text-primary-foreground" />
            <BudgetTile label="Wants" sub="Food out, fun" amount={budget.wants} currency={a.currency ?? "USD"} cls="bg-accent text-accent-foreground" />
            <BudgetTile label="Savings" sub="Goals, rainy day" amount={budget.savings} currency={a.currency ?? "USD"} cls="bg-lime text-primary" />
          </div>
          </> : <p className="text-muted-foreground">No budget yet. <Link to="/settings" className="font-medium text-primary underline">Add a budget in Settings</Link>.</p>}
        </Card>

        <Card title="Recent purchases" className="md:col-span-2">
          {a.transactions.length === 0 && <p className="text-muted-foreground">No transactions yet.</p>}
          <ul className="divide-y divide-border">
            {a.transactions.map((t) => (
              <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.merchant}</p>
                  <p className="text-sm text-muted-foreground">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t.bucket}</span>{" "}
                    {t.date && <><time dateTime={t.date}>{displayDate(t.date)}</time> · </>}
                    {t.daysAgo === 0 ? "Today" : t.daysAgo === 1 ? "Yesterday" : `${t.daysAgo} days ago`}
                  </p>
                </div>
                <span className="font-semibold">−{fmt(t.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </main>
  );
}

function Card({ title, icon, children, className = "" }: { title: string; icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl border border-border bg-card p-6 ${className}`}>
      <h2 className="mb-4 flex items-center gap-2 text-xl font-bold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function BudgetTile({ label, sub, amount, currency, cls }: { label: string; sub: string; amount: number; currency?: string; cls: string }) {
  return (
    <div className={`rounded-2xl p-4 ${cls}`}>
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="font-display text-3xl font-bold">{money(amount, currency)}</p>
      <p className="text-xs opacity-80">{sub}</p>
    </div>
  );
}
