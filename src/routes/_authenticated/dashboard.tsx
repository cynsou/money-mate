import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { bankAccountsQuery, profileQuery } from "../../lib/accounts";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CalendarClock, Sparkles, MessageCircle } from "lucide-react";
import {
  accountFor,
  buildAlerts,
  money,
  safeToSpend,
  spendingByBucket,
  starterBudget,
  upcomingBills,
} from "../../lib/money";
import { getWeeklyRecap } from "../../lib/coach.functions";

export const Route = createFileRoute("/_authenticated/dashboard")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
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
  const { account: a, isSample } = accountFor(accounts.map((x) => x.balance), profile?.displayName ?? "");
  const safe = safeToSpend(a.balance, a.bills);
  const bills = upcomingBills(a.bills);
  const alerts = buildAlerts(a);
  const week = spendingByBucket(a.transactions);
  const weekTotal = week.reduce((s, w) => s + w.total, 0);
  const budget = starterBudget(a.monthlyIncome);
  const recapFn = useServerFn(getWeeklyRecap);
  const recap = useMutation({ mutationFn: () => recapFn() });

  return (
    <main className="mx-auto max-w-5xl px-5 pb-20">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-bold">Hey {a.name} 👋</h2>
        {isSample ? (
          <Link to="/settings" className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            Showing a sample balance · add your bank account in Settings →
          </Link>
        ) : (
          <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
            Balance from {accounts.length} bank account{accounts.length === 1 ? "" : "s"} · bills and purchases are samples
          </span>
        )}
      </div>

      <section className="relative overflow-hidden rounded-[2rem] bg-primary p-8 text-primary-foreground sm:p-12">
        <div className="absolute -right-16 -top-16 size-64 rounded-full bg-lime opacity-90" aria-hidden />
        <div className="relative">
          <p className="text-sm font-medium uppercase tracking-widest opacity-80">Safe to spend</p>
          <h1 className="mt-2 font-display text-7xl font-extrabold sm:text-8xl">{money(safe)}</h1>
          <p className="mt-4 max-w-md text-lg opacity-90">
            You have {money(a.balance)} in the bank, but {money(a.balance - safe)} is already spoken for by bills in the next two weeks.
          </p>
          <Link
            to="/coach"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-semibold text-primary transition-transform hover:scale-[1.03]"
          >
            <MessageCircle className="size-4" /> Can I afford it?
          </Link>
        </div>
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
          <ul className="divide-y divide-border">
            {bills.map((b) => (
              <li key={b.name} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium">{b.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {b.dueInDays === 0 ? "Due today" : b.dueInDays === 1 ? "Due tomorrow" : `In ${b.dueInDays} days`}
                  </p>
                </div>
                <span className="font-semibold">{money(b.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Where it went this week">
          <p className="mb-4 font-display text-3xl font-bold">{money(weekTotal)}</p>
          <ul className="space-y-3">
            {week.map((w) => (
              <li key={w.bucket}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{w.bucket}</span>
                  <span>{money(w.total)}</span>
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
          <ul className="space-y-4">
            {a.goals.map((g) => {
              const pct = Math.min(100, Math.round((g.saved / g.target) * 100));
              return (
                <li key={g.name}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{g.name}</span>
                    <span className="text-muted-foreground">
                      {money(g.saved)} of {money(g.target)}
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

        <Card title="Your starter budget (50/30/20)" className="md:col-span-2">
          <p className="mb-4 text-sm text-muted-foreground">Based on {money(a.monthlyIncome)} a month. No setup needed.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <BudgetTile label="Needs" sub="Rent, bills, groceries" amount={budget.needs} cls="bg-primary text-primary-foreground" />
            <BudgetTile label="Wants" sub="Food out, fun" amount={budget.wants} cls="bg-accent text-accent-foreground" />
            <BudgetTile label="Savings" sub="Goals, rainy day" amount={budget.savings} cls="bg-lime text-primary" />
          </div>
        </Card>

        <Card title="Recent purchases" className="md:col-span-2">
          <ul className="divide-y divide-border">
            {a.transactions.map((t) => (
              <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.merchant}</p>
                  <p className="text-sm text-muted-foreground">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t.bucket}</span>{" "}
                    {t.daysAgo === 0 ? "Today" : t.daysAgo === 1 ? "Yesterday" : `${t.daysAgo} days ago`}
                  </p>
                </div>
                <span className="font-semibold">−{money(t.amount)}</span>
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

function BudgetTile({ label, sub, amount, cls }: { label: string; sub: string; amount: number; cls: string }) {
  return (
    <div className={`rounded-2xl p-4 ${cls}`}>
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="font-display text-3xl font-bold">{money(amount)}</p>
      <p className="text-xs opacity-80">{sub}</p>
    </div>
  );
}
