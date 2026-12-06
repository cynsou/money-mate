import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  Check,
  Landmark,
  MessageCircle,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { bankAccountsQuery, profileQuery } from "../../lib/accounts";
import {
  buildAlerts,
  buildForecastCalendar,
  calculateSafeToSpendSummary,
  detectSubscriptions,
  money,
  spendingByBucket,
  primaryBudget,
  upcomingBills,
} from "../../lib/money";
import { displayDate } from "../../lib/dates";
  starterBudget,
  type Bucket,
} from "../../lib/money";
import { getWeeklyRecap } from "../../lib/coach.functions";
import { useUserLedger } from "../../lib/userLedger";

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
      { title: "Ledger — MoneyMate" },
      { name: "robots", content: "noindex" },
      {
        name: "description",
        content: "See what is safe to spend after upcoming bills, in one clear number.",
      },
      { property: "og:title", content: "Ledger — MoneyMate" },
      {
        property: "og:description",
        content: "See what is safe to spend after upcoming bills, in one clear number.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

const BUCKETS: Bucket[] = ["Food", "Rent", "Fun", "Transport", "Subscriptions", "School"];
const INITIAL_TX_LIMIT = 8;

const formInputCls =
  "min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/75";

function Dashboard() {
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);

  const {
    account: a,
    isSampleBalance,
    hasCustomEdits,
    sandboxSynced,
    addBill,
    toggleBillPaid,
    deleteBill,
    addTransaction,
    deleteTransaction,
    syncSandboxTransactions,
    addGoal,
    contributeToGoal,
    deleteGoal,
    resetSampleData,
  } = useUserLedger(
    profile?.id,
    accounts.map((x) => x.balance),
    profile?.displayName ?? "",
  );

  // Real-time balance simulator state
  const [simOpen, setSimOpen] = useState(false);
  const [simBalance, setSimBalance] = useState<number | null>(null);
  const effectiveAccount = simOpen && simBalance !== null ? { ...a, balance: simBalance } : a;

  const sts = calculateSafeToSpendSummary(effectiveAccount);
  const alerts = buildAlerts(effectiveAccount);
  const forecast = buildForecastCalendar(effectiveAccount, 14);
  const subs = detectSubscriptions(effectiveAccount);
  const week = spendingByBucket(effectiveAccount.transactions);
  const weekTotal = Math.round(week.reduce((s, w) => s + w.total, 0) * 100) / 100;
  const budget = starterBudget(effectiveAccount.monthlyIncome);

  // Forecast day inspector
  const [selectedDayOffset, setSelectedDayOffset] = useState<number>(0);
  const selectedDay = forecast.days[selectedDayOffset] ?? forecast.days[0];

  // Add Bill form state
  const [showBillForm, setShowBillForm] = useState(false);
  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDueDays, setBillDueDays] = useState("5");
  const [billRecurring, setBillRecurring] = useState(true);

  // Add Purchase form state & pagination
  const [showTxForm, setShowTxForm] = useState(false);
  const [txMerchant, setTxMerchant] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txBucket, setTxBucket] = useState<Bucket | "auto">("auto");
  const [showAllTx, setShowAllTx] = useState(false);

  // Add Goal form state
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalSaved, setGoalSaved] = useState("");

  const recapFn = useServerFn(getWeeklyRecap);
  const recap = useMutation({
    mutationFn: () =>
      recapFn({
        data: {
          ledger: {
            bills: effectiveAccount.bills,
            transactions: effectiveAccount.transactions,
            goals: effectiveAccount.goals,
            monthlyIncome: effectiveAccount.monthlyIncome,
          },
        },
      }),
  });

  // Solid semantic status surface (no decorative gradients, glow, or blobs)
  const heroSurfaceCls =
    sts.riskColor === "green"
      ? "bg-status-safe text-status-safe-foreground"
      : sts.riskColor === "yellow"
        ? "bg-status-caution text-status-caution-foreground"
        : "bg-status-risk text-status-risk-foreground";

  const heroBadgeLabel =
    sts.riskColor === "green"
      ? "Healthy · Above $100 buffer"
      : sts.riskColor === "yellow"
        ? "Caution · Under $100 buffer"
        : "At Risk · Shortfall ahead";

  const sortedBills = [...effectiveAccount.bills].sort((x, y) => x.dueInDays - y.dueInDays);
  const visibleTransactions = showAllTx
    ? effectiveAccount.transactions
    : effectiveAccount.transactions.slice(0, INITIAL_TX_LIMIT);

  return (
    <main id="main-content" className="mx-auto max-w-5xl px-5 pb-20 pt-6 sm:pt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="truncate text-2xl font-extrabold text-foreground sm:text-3xl">
          {effectiveAccount.name}&apos;s Ledger
        </h1>

        {hasCustomEdits && (
          <button
            type="button"
            onClick={resetSampleData}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <RotateCcw className="size-3.5" /> Restore sample ledger
          </button>
        )}
      </div>

      {/* PROMINENT PLAID BANK VERIFICATION / UPDATE BANNER */}
      {isSampleBalance ? (
        <section
          aria-label="Connect your bank with Plaid"
          className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/35 bg-card p-5"
        >
          <div className="flex min-w-0 items-start gap-3">
            <Landmark className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="min-w-0 text-sm">
              <p className="font-bold text-foreground">
                Showing sample ledger — verify your bank accounts with Plaid
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Link your checking and savings accounts via Plaid Sandbox (using your demo test user
                credentials) to load real or custom mock balances and transactions.
              </p>
            </div>
          </div>
          <Link
            to="/banks"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Landmark className="size-4" />
            Verify &amp; add bank with Plaid
          </Link>
        </section>
      ) : (
        <section
          aria-label="Verified Plaid bank accounts"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-3.5"
        >
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <Landmark className="size-4 shrink-0 text-primary" />
            <p className="truncate text-foreground">
              <strong>
                {accounts.length} verified account{accounts.length === 1 ? "" : "s"}
              </strong>{" "}
              <span className="text-muted-foreground">
                ({[...new Set(accounts.map((x) => x.bank_name))].join(", ")})
              </span>
            </p>
          </div>
          <Link
            to="/banks"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground transition-opacity hover:opacity-90"
          >
            <SlidersHorizontal className="size-3.5" />
            Update or add accounts (Plaid)
          </Link>
        </section>
      )}

      {/* SAFE TO SPEND HERO LEDGER CARD (SOLID SEMANTIC STATES) */}
      <section
        aria-label="Safe to Spend summary"
        aria-live="polite"
        className={`rounded-2xl border border-border/40 p-6 transition-colors sm:p-8 ${heroSurfaceCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider opacity-90">
            Safe to Spend · Next 14 days
          </p>
          <span className="rounded-lg border border-current/25 bg-black/15 px-3 py-1 text-xs font-semibold">
            {heroBadgeLabel}
          </span>
        </div>

        <p className="mt-3 font-display text-5xl font-extrabold tabular-nums sm:text-6xl">
          {money(sts.safeToSpend)}
        </p>
        <p className="mt-2.5 max-w-2xl text-sm leading-relaxed opacity-95 sm:text-base">
          {sts.message}
        </p>

        <dl className="mt-6 grid gap-3 border-t border-current/20 pt-5 text-sm sm:grid-cols-3 sm:gap-6">
          <div className="flex items-baseline justify-between sm:block">
            <dt className="text-xs opacity-80">Checking balance</dt>
            <dd className="font-display text-lg font-bold tabular-nums sm:mt-0.5">
              {money(sts.currentBalance)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between sm:block">
            <dt className="text-xs opacity-80">Unpaid bills (14d)</dt>
            <dd className="font-display text-lg font-bold tabular-nums sm:mt-0.5">
              −{money(sts.unpaidBillsTotal)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between sm:block">
            <dt className="text-xs opacity-80">Recurring charges</dt>
            <dd className="font-display text-lg font-bold tabular-nums sm:mt-0.5">
              −{money(sts.recurringTotal)}
            </dd>
          </div>
        </dl>

        {sts.shortfall > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-current/25 bg-black/20 px-4 py-3 text-sm font-semibold"
          >
            Shortfall alert: Upcoming obligations exceed checking by {money(sts.shortfall)}. Mark
            paid bills below or pause extra spending.
          </div>
        )}

        {simOpen && (
          <div className="mt-5 rounded-xl border border-current/25 bg-black/20 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <label htmlFor="sim-balance-slider">
                Simulate checking balance (does not change saved accounts)
              </label>
              <span className="font-display text-sm font-bold tabular-nums">
                {money(effectiveAccount.balance)}
              </span>
            </div>
            <input
              id="sim-balance-slider"
              type="range"
              min={0}
              max={Math.max(1500, Math.ceil(a.balance + 600))}
              step={5}
              value={effectiveAccount.balance}
              onChange={(e) => setSimBalance(Number(e.target.value))}
              className="min-h-11 w-full cursor-pointer accent-lime"
            />
            <div className="mt-1 flex justify-between text-[11px] opacity-85">
              <span>At Risk (&lt;$0)</span>
              <span>Caution ($0–$100)</span>
              <span>Healthy (&gt;$100)</span>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to="/coach"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-card px-5 py-2.5 text-sm font-semibold text-card-foreground transition-opacity hover:opacity-95"
          >
            <MessageCircle className="size-4 text-primary" /> Check a purchase with Coach
          </Link>
          <button
            type="button"
            onClick={() => {
              if (simOpen) {
                setSimOpen(false);
                setSimBalance(null);
              } else {
                setSimBalance(a.balance);
                setSimOpen(true);
              }
            }}
            aria-expanded={simOpen}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-current/30 bg-black/15 px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-black/25"
          >
            <SlidersHorizontal className="size-4" />
            {simOpen ? "Close balance simulator" : "Simulate balance"}
          </button>
        </div>
      </section>

      {/* PROACTIVE ALERTS */}
      {alerts.length > 0 && (
        <section className="mt-6 space-y-2.5" aria-label="Upcoming bill and balance warnings">
          {alerts.map((al) => (
            <div
              key={al.title}
              role="status"
              className={`flex items-start gap-3 rounded-xl border p-4 ${
                al.level === "danger"
                  ? "border-destructive/30 bg-status-risk-subtle text-status-risk-subtle-foreground"
                  : "border-border bg-status-caution-subtle text-status-caution-subtle-foreground"
              }`}
            >
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{al.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed opacity-90">{al.detail}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {/* INTERACTIVE BILLS & OBLIGATIONS */}
        <Card
          title="Upcoming bills"
          icon={<CalendarClock className="size-5 text-primary" />}
          action={
            <button
              type="button"
              aria-expanded={showBillForm}
              onClick={() => setShowBillForm((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" /> {showBillForm ? "Cancel" : "Add bill"}
            </button>
          }
        >
          {showBillForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!billName.trim() || !Number(billAmount)) return;
                addBill({
                  name: billName,
                  amount: Number(billAmount),
                  dueInDays: Number(billDueDays) || 0,
                  isRecurring: billRecurring,
                });
                setBillName("");
                setBillAmount("");
                setBillDueDays("5");
                setShowBillForm(false);
              }}
              className="mb-4 grid gap-3 rounded-xl border border-border bg-muted/50 p-4 text-sm"
            >
              <div>
                <label
                  htmlFor="bill-name-input"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Bill name
                </label>
                <input
                  id="bill-name-input"
                  required
                  placeholder="e.g. Electric utility"
                  value={billName}
                  onChange={(e) => setBillName(e.target.value)}
                  className={formInputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="bill-amount-input"
                    className="mb-1 block text-xs font-semibold text-foreground"
                  >
                    Amount ($)
                  </label>
                  <input
                    id="bill-amount-input"
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="45.00"
                    value={billAmount}
                    onChange={(e) => setBillAmount(e.target.value)}
                    className={formInputCls}
                  />
                </div>
                <div>
                  <label
                    htmlFor="bill-due-input"
                    className="mb-1 block text-xs font-semibold text-foreground"
                  >
                    Due in (days)
                  </label>
                  <input
                    id="bill-due-input"
                    required
                    type="number"
                    min="0"
                    max="60"
                    placeholder="5"
                    value={billDueDays}
                    onChange={(e) => setBillDueDays(e.target.value)}
                    className={formInputCls}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label
                  htmlFor="bill-recurring-checkbox"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
                >
                  <input
                    id="bill-recurring-checkbox"
                    type="checkbox"
                    checked={billRecurring}
                    onChange={(e) => setBillRecurring(e.target.checked)}
                    className="size-4 rounded accent-primary"
                  />
                  Repeats every month
                </label>
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Save bill
                </button>
              </div>
            </form>
          )}

          {sortedBills.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              <p>
                No bills scheduled yet. Add rent, utilities, or phone bills so Safe to Spend holds
                that cash back.
              </p>
              {!showBillForm && (
                <button
                  type="button"
                  onClick={() => setShowBillForm(true)}
                  className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground"
                >
                  Add your first bill
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {sortedBills.map((b) => {
                const key = b.id ?? b.name;
                return (
                  <li key={key} className="flex items-center justify-between gap-2 py-2">
                    <div className="flex min-w-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleBillPaid(key)}
                        aria-label={b.isPaid ? `Mark ${b.name} unpaid` : `Mark ${b.name} paid`}
                        aria-pressed={Boolean(b.isPaid)}
                        title={b.isPaid ? "Mark unpaid" : "Mark paid"}
                        className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-muted"
                      >
                        <span
                          className={`grid size-5 place-items-center rounded-md border transition-colors ${
                            b.isPaid
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-input bg-background"
                          }`}
                        >
                          {b.isPaid && <Check className="size-3.5" />}
                        </span>
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-semibold ${b.isPaid ? "line-through opacity-55" : ""}`}
                        >
                          {b.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {b.isPaid
                            ? "Paid · excluded from 14d hold"
                            : b.dueInDays === 0
                              ? "Due today"
                              : b.dueInDays === 1
                                ? "Due tomorrow"
                                : `Due in ${b.dueInDays} days`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="text-sm font-semibold tabular-nums">{money(b.amount)}</span>
                      <button
                        type="button"
                        onClick={() => deleteBill(key)}
                        aria-label={`Delete bill ${b.name}`}
                        className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* WHERE IT WENT THIS WEEK */}
        <Card title="Last 7 days by category">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <p className="font-display text-3xl font-bold tabular-nums text-foreground">
              {money(weekTotal)}
            </p>
            <span className="text-xs text-muted-foreground">7-day total</span>
          </div>
          {week.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              No purchases logged in the last 7 days. Log a purchase below or import sandbox
              transactions to see category totals.
            </p>
          ) : (
            <ul className="space-y-3.5">
              {week.map((w) => {
                const pct = weekTotal > 0 ? Math.round((w.total / weekTotal) * 100) : 0;
                return (
                  <li key={w.bucket}>
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-foreground">{w.bucket}</span>
                      <span className="font-semibold tabular-nums text-foreground">
                        {money(w.total)}{" "}
                        <span className="text-xs font-normal text-muted-foreground">({pct}%)</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-muted">
                      <div
                        className="h-2 rounded-full bg-primary"
                        style={{ width: `${weekTotal > 0 ? (w.total / weekTotal) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* MONEY FORECAST CALENDAR (14-DAY) */}
        <Card
          title="14-day balance forecast"
          icon={<CalendarDays className="size-5 text-primary" />}
          className="md:col-span-2"
          action={
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              <span className="rounded-lg bg-status-safe-subtle px-2.5 py-1 text-status-safe-subtle-foreground">
                Payday
              </span>
              <span className="rounded-lg bg-status-caution-subtle px-2.5 py-1 text-status-caution-subtle-foreground">
                Bill due
              </span>
              <span className="rounded-lg bg-status-risk-subtle px-2.5 py-1 text-status-risk-subtle-foreground">
                Under $50 / Shortfall
              </span>
            </div>
          }
        >
          <p className="mb-4 text-sm text-muted-foreground">
            Lowest projected balance:{" "}
            <strong
              className={`tabular-nums ${forecast.lowestBalance < 0 ? "text-destructive" : "text-foreground"}`}
            >
              {money(forecast.lowestBalance)}
            </strong>{" "}
            on {forecast.lowestDayLabel}. Select any day to inspect scheduled bills or deposits.
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
            {forecast.days.map((d) => {
              const dayCls =
                d.status === "red"
                  ? "border-destructive/35 bg-status-risk-subtle text-status-risk-subtle-foreground"
                  : d.status === "green"
                    ? "border-primary/35 bg-status-safe-subtle text-status-safe-subtle-foreground"
                    : d.status === "yellow"
                      ? "border-border bg-status-caution-subtle text-status-caution-subtle-foreground"
                      : "border-border bg-background text-foreground";
              const isSelected = selectedDayOffset === d.dayOffset;

              return (
                <button
                  key={d.dayOffset}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedDayOffset(d.dayOffset)}
                  className={`flex min-h-[4.75rem] flex-col items-start justify-between rounded-xl border p-3 text-left transition-colors ${dayCls} ${
                    isSelected
                      ? "ring-2 ring-ring ring-offset-1 ring-offset-card"
                      : "hover:bg-muted/60"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1 text-[11px] font-semibold opacity-85">
                    <span>{d.weekdayLabel}</span>
                    <span>{d.dateLabel}</span>
                  </div>
                  <strong className="mt-1.5 text-sm font-extrabold tabular-nums">
                    {money(d.projectedBalance)}
                  </strong>
                  <span className="mt-1 line-clamp-1 text-[11px] opacity-90">
                    {d.events.length > 0
                      ? d.events.map((e) => e.label).join(", ")
                      : d.status === "red"
                        ? "Low buffer"
                        : "No bills"}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div className="mt-4 rounded-xl border border-border bg-muted/45 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-foreground">
                  {selectedDay.weekdayLabel}, {selectedDay.dateLabel}
                </strong>
                <span className="font-bold tabular-nums text-foreground">
                  Projected close: {money(selectedDay.projectedBalance)}
                </span>
              </div>
              {selectedDay.events.length > 0 ? (
                <ul className="mt-2.5 divide-y divide-border/70 text-xs">
                  {selectedDay.events.map((ev, idx) => (
                    <li key={idx} className="flex justify-between py-1.5">
                      <span className="font-medium text-foreground">{ev.label}</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          ev.amount > 0 ? "text-status-safe-subtle-foreground" : "text-foreground"
                        }`}
                      >
                        {ev.amount > 0 ? `+${money(ev.amount)}` : `−${money(Math.abs(ev.amount))}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  No bills or paychecks scheduled on this date.
                </p>
              )}
              {selectedDay.riskReason && (
                <p className="mt-2 text-xs font-semibold text-destructive">
                  {selectedDay.riskReason}
                </p>
              )}
            </div>
          )}
        </Card>

        {/* WEEKLY AI RECAP */}
        <Card title="10-second weekly recap">
          {recap.data?.reply ? (
            <p className="text-sm leading-relaxed text-foreground">{recap.data.reply}</p>
          ) : recap.data?.error || recap.isError ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-status-risk-subtle p-3.5 text-sm text-status-risk-subtle-foreground"
            >
              {recap.data?.error ?? "Couldn't generate your recap right now."}
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Get a 3-sentence summary of your top spending bucket, next bill due, and one way to
              keep your buffer healthy.
            </p>
          )}
          <button
            type="button"
            onClick={() => recap.mutate()}
            disabled={recap.isPending}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-secondary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {recap.isPending
              ? "Summarizing your week…"
              : recap.data?.error || recap.isError
                ? "Retry weekly recap"
                : recap.data
                  ? "Refresh weekly recap"
                  : "Generate weekly recap"}
          </button>
        </Card>

        {/* INTERACTIVE SAVINGS GOALS */}
        <Card
          title="Savings goals"
          action={
            <button
              type="button"
              aria-expanded={showGoalForm}
              onClick={() => setShowGoalForm((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" /> {showGoalForm ? "Cancel" : "Add goal"}
            </button>
          }
        >
          {showGoalForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!goalName.trim() || !Number(goalTarget)) return;
                addGoal({
                  name: goalName,
                  target: Number(goalTarget),
                  saved: Number(goalSaved) || 0,
                });
                setGoalName("");
                setGoalTarget("");
                setGoalSaved("");
                setShowGoalForm(false);
              }}
              className="mb-4 grid gap-3 rounded-xl border border-border bg-muted/50 p-4 text-sm"
            >
              <div>
                <label
                  htmlFor="goal-name-input"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Goal name
                </label>
                <input
                  id="goal-name-input"
                  required
                  placeholder="e.g. Fall textbooks"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  className={formInputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="goal-target-input"
                    className="mb-1 block text-xs font-semibold text-foreground"
                  >
                    Target ($)
                  </label>
                  <input
                    id="goal-target-input"
                    required
                    type="number"
                    min="1"
                    step="1"
                    placeholder="250"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    className={formInputCls}
                  />
                </div>
                <div>
                  <label
                    htmlFor="goal-saved-input"
                    className="mb-1 block text-xs font-semibold text-foreground"
                  >
                    Saved so far ($)
                  </label>
                  <input
                    id="goal-saved-input"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={goalSaved}
                    onChange={(e) => setGoalSaved(e.target.value)}
                    className={formInputCls}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Save goal
                </button>
              </div>
            </form>
          )}

          {effectiveAccount.goals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              <p>
                No savings goals yet. Start with a small buffer like $150 for textbooks or
                emergencies.
              </p>
              {!showGoalForm && (
                <button
                  type="button"
                  onClick={() => setShowGoalForm(true)}
                  className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground"
                >
                  Create a goal
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-4">
              {effectiveAccount.goals.map((g) => {
                const key = g.id ?? g.name;
                const pct = Math.min(100, Math.round((g.saved / g.target) * 100));
                return (
                  <li key={key} className="rounded-xl border border-border/70 bg-background p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{g.name}</p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {money(g.saved)} of {money(g.target)} ({pct}%)
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => contributeToGoal(key, 10)}
                          aria-label={`Add $10 toward ${g.name}`}
                          className="inline-flex min-h-11 items-center rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground transition-opacity hover:opacity-90"
                        >
                          +$10
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteGoal(key)}
                          aria-label={`Delete goal ${g.name}`}
                          className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2.5 h-2.5 rounded-full bg-muted">
                      <div
                        className="h-2.5 rounded-full bg-primary transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* SUBSCRIPTION SPOTTER */}
        <Card title="Recurring subscriptions" icon={<Repeat className="size-5 text-primary" />}>
          {subs.items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              No recurring subscriptions detected in your bills or recent purchases.
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted-foreground">
                {subs.items.length} active plan{subs.items.length === 1 ? "" : "s"} totaling{" "}
                <strong className="font-semibold text-foreground tabular-nums">
                  {money(subs.monthlyTotal)}/mo
                </strong>{" "}
                (<span className="tabular-nums">{money(subs.yearlyTotal)}/yr</span>).
              </p>
              <ul className="divide-y divide-border text-sm">
                {subs.items.map((s) => (
                  <li key={s.name} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="truncate font-medium text-foreground">{s.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">
                      {money(s.monthlyAmount)}/mo
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        {/* 50/30/20 STARTER BUDGET */}
        <Card title="50 / 30 / 20 monthly split">
          <p className="mb-4 text-sm text-muted-foreground">
            Reference split for{" "}
            <strong className="font-semibold text-foreground tabular-nums">
              {money(effectiveAccount.monthlyIncome)}/mo
            </strong>{" "}
            income.
          </p>
          <dl className="grid gap-2.5 sm:grid-cols-3">
            <BudgetTile label="Needs (50%)" sub="Rent, utilities" amount={budget.needs} />
            <BudgetTile label="Wants (30%)" sub="Dining, outings" amount={budget.wants} />
            <BudgetTile label="Savings (20%)" sub="Goals, buffer" amount={budget.savings} />
          </dl>
        </Card>

        {/* RECENT PURCHASES + ADD TRANSACTION + SANDBOX SYNC */}
        <Card
          title="Recent purchases"
          className="md:col-span-2"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/banks"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <Landmark className="size-3.5 text-primary" />
                Plaid bank sync
              </Link>
              <button
                type="button"
                aria-expanded={showTxForm}
                onClick={() => setShowTxForm((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground transition-opacity hover:opacity-90"
              >
                <Plus className="size-3.5" /> {showTxForm ? "Cancel" : "Log purchase"}
              </button>
            </div>
          }
        >
          {showTxForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!txMerchant.trim() || !Number(txAmount)) return;
                addTransaction({
                  merchant: txMerchant,
                  amount: Number(txAmount),
                  ...(txBucket === "auto" ? {} : { bucket: txBucket }),
                });
                setTxMerchant("");
                setTxAmount("");
                setTxBucket("auto");
                setShowTxForm(false);
              }}
              className="mb-4 grid items-end gap-3 rounded-xl border border-border bg-muted/50 p-4 text-sm sm:grid-cols-[1.5fr_0.8fr_1fr_auto]"
            >
              <div>
                <label
                  htmlFor="tx-merchant-input"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Merchant
                </label>
                <input
                  id="tx-merchant-input"
                  required
                  placeholder="e.g. Campus Market"
                  value={txMerchant}
                  onChange={(e) => setTxMerchant(e.target.value)}
                  className={formInputCls}
                />
              </div>

              <div>
                <label
                  htmlFor="tx-amount-input"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Amount ($)
                </label>
                <input
                  id="tx-amount-input"
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="12.50"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className={formInputCls}
                />
              </div>

              <div>
                <label
                  htmlFor="tx-bucket-select"
                  className="mb-1 block text-xs font-semibold text-foreground"
                >
                  Category
                </label>
                <select
                  id="tx-bucket-select"
                  value={txBucket}
                  onChange={(e) => setTxBucket(e.target.value as Bucket | "auto")}
                  className={formInputCls}
                >
                  <option value="auto">Auto-detect category</option>
                  {BUCKETS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                Log purchase
              </button>
            </form>
          )}

          {effectiveAccount.transactions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
              <p>No purchases recorded yet.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowTxForm(true)}
                  className="inline-flex min-h-11 items-center rounded-xl bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground"
                >
                  Log a purchase
                </button>
                {!sandboxSynced && (
                  <button
                    type="button"
                    onClick={syncSandboxTransactions}
                    className="inline-flex min-h-11 items-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    Import test bank activity
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {visibleTransactions.map((t) => (
                  <li
                    key={t.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {t.merchant}
                        </p>
                        {t.id.startsWith("plaid-sbx-") && (
                          <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground">
                            Test bank
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/85">{t.bucket}</span> ·{" "}
                        {t.daysAgo === 0
                          ? "Today"
                          : t.daysAgo === 1
                            ? "Yesterday"
                            : `${t.daysAgo} days ago`}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      −{money(t.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteTransaction(t.id)}
                      aria-label={`Delete purchase at ${t.merchant}`}
                      className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>

              {effectiveAccount.transactions.length > INITIAL_TX_LIMIT && (
                <div className="mt-4 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAllTx((v) => !v)}
                    className="inline-flex min-h-11 items-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                  >
                    {showAllTx
                      ? `Show latest ${INITIAL_TX_LIMIT} purchases`
                      : `Show all ${effectiveAccount.transactions.length} purchases`}
                  </button>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </main>
  );
}

function Card({
  title,
  icon,
  action,
  children,
  className = "",
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-border bg-card p-5 sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground sm:text-xl">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function BudgetTile({ label, sub, amount }: { label: string; sub: string; amount: number }) {
  return (
    <div className="rounded-xl border border-border bg-muted/45 p-3.5">
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
        {money(amount)}
      </dd>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
