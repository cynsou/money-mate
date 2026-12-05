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
  Sparkles,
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

const BUCKETS: Bucket[] = ["Food", "Rent", "Fun", "Transport", "Subscriptions", "School"];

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

  // Real-time balance simulator state (optional toggle on hero card)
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

  // Add Purchase form state
  const [showTxForm, setShowTxForm] = useState(false);
  const [txMerchant, setTxMerchant] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txBucket, setTxBucket] = useState<Bucket | "auto">("auto");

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

  // Hero card Green / Yellow / Red styling
  const heroBg =
    sts.riskColor === "green"
      ? "bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-700 text-white"
      : sts.riskColor === "yellow"
        ? "bg-gradient-to-br from-amber-800 via-amber-700 to-amber-600 text-white"
        : "bg-gradient-to-br from-rose-900 via-red-800 to-red-700 text-white";

  const heroBadge =
    sts.riskColor === "green"
      ? "● Green · Healthy"
      : sts.riskColor === "yellow"
        ? "▲ Yellow · Caution"
        : "■ Red · At Risk";

  const sortedBills = [...effectiveAccount.bills].sort((x, y) => x.dueInDays - y.dueInDays);

  return (
    <main className="mx-auto max-w-5xl px-5 pb-20">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-bold">Hey {effectiveAccount.name} 👋</h2>
          {isSampleBalance ? (
            <Link
              to="/settings"
              className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Sample checking balance · add your bank in Settings →
            </Link>
          ) : (
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
              Live balance from {accounts.length} bank account{accounts.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {hasCustomEdits && (
          <button
            type="button"
            onClick={resetSampleData}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <RotateCcw className="size-3.5" /> Reset demo items
          </button>
        )}
      </div>

      {/* SAFE TO SPEND REAL-TIME HERO CARD (GREEN / YELLOW / RED STATES) */}
      <section
        aria-label="Safe to Spend"
        aria-live="polite"
        className={`relative overflow-hidden rounded-[2rem] p-8 shadow-xl transition-colors sm:p-10 ${heroBg}`}
      >
        <div className="absolute -right-16 -top-16 size-64 rounded-full bg-white/10" aria-hidden />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-widest opacity-85">
              Safe to Spend · Real-Time
            </p>
            <span className="rounded-full border border-white/30 bg-white/15 px-3.5 py-1 text-xs font-bold">
              {heroBadge}
            </span>
          </div>

          <h1 className="mt-3 font-display text-6xl font-extrabold tabular-nums sm:text-7xl">
            {money(sts.safeToSpend)}
          </h1>
          <p className="mt-3 max-w-xl text-base opacity-95 sm:text-lg">{sts.message}</p>

          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-white/25 pt-5 text-sm">
            <div>
              <span className="block text-xs opacity-75">Current balance</span>
              <strong className="text-base font-bold tabular-nums sm:text-lg">
                {money(sts.currentBalance)}
              </strong>
            </div>
            <div>
              <span className="block text-xs opacity-75">− Bills (14d)</span>
              <strong className="text-base font-bold tabular-nums sm:text-lg">
                {money(sts.unpaidBillsTotal)}
              </strong>
            </div>
            <div>
              <span className="block text-xs opacity-75">− Recurring</span>
              <strong className="text-base font-bold tabular-nums sm:text-lg">
                {money(sts.recurringTotal)}
              </strong>
            </div>
          </div>

          {sts.shortfall > 0 && (
            <div role="alert" className="mt-4 rounded-2xl bg-black/25 px-4 py-2.5 text-sm font-semibold">
              Shortfall warning: You need {money(sts.shortfall)} more to cover upcoming obligations.
            </div>
          )}

          {simOpen && (
            <div className="mt-5 rounded-2xl border border-white/25 bg-black/20 p-4">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <label htmlFor="sim-balance-slider">Test "What-If" Balance in Real Time:</label>
                <span>{money(effectiveAccount.balance)}</span>
              </div>
              <input
                id="sim-balance-slider"
                type="range"
                min={0}
                max={Math.max(1500, Math.ceil(a.balance + 600))}
                step={5}
                value={effectiveAccount.balance}
                onChange={(e) => setSimBalance(Number(e.target.value))}
                className="w-full accent-lime"
              />
              <div className="mt-1 flex justify-between text-[11px] opacity-80">
                <span>Red (&lt;$0)</span>
                <span>Yellow ($0–$100)</span>
                <span>Green (&gt;$100)</span>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to="/coach"
              className="inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-semibold text-emerald-950 transition-transform hover:scale-[1.02]"
            >
              <MessageCircle className="size-4" /> Can I afford it? (Voice + Chat)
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
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-3 text-sm font-semibold hover:bg-white/20"
            >
              <SlidersHorizontal className="size-4" />
              {simOpen ? "Exit Balance Test" : "What-If Slider"}
            </button>
          </div>
        </div>
      </section>

      {/* PROACTIVE ALERTS */}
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
        {/* INTERACTIVE BILLS & OBLIGATIONS */}
        <Card
          title="Coming up (Bills)"
          icon={<CalendarClock className="size-5" />}
          action={
            <button
              type="button"
              onClick={() => setShowBillForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground hover:opacity-90"
            >
              <Plus className="size-3.5" /> Add bill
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
              className="mb-4 grid gap-2 rounded-2xl border border-border bg-muted/40 p-3 text-sm"
            >
              <input
                required
                placeholder="Bill name (e.g. Electric)"
                value={billName}
                onChange={(e) => setBillName(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="Amount ($)"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                  className="rounded-xl border border-input bg-background px-3 py-2"
                />
                <input
                  required
                  type="number"
                  min="0"
                  max="60"
                  placeholder="Due in days"
                  value={billDueDays}
                  onChange={(e) => setBillDueDays(e.target.value)}
                  className="rounded-xl border border-input bg-background px-3 py-2"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={billRecurring}
                    onChange={(e) => setBillRecurring(e.target.checked)}
                  />
                  Repeats monthly
                </label>
                <button
                  type="submit"
                  className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground"
                >
                  Save bill
                </button>
              </div>
            </form>
          )}

          <ul className="divide-y divide-border">
            {sortedBills.map((b) => {
              const key = b.id ?? b.name;
              return (
                <li key={key} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleBillPaid(key)}
                      aria-label={b.isPaid ? `Mark ${b.name} unpaid` : `Mark ${b.name} paid`}
                      title={b.isPaid ? "Mark unpaid" : "Mark paid"}
                      className={`grid size-6 shrink-0 place-items-center rounded-lg border transition-colors ${b.isPaid ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:border-primary"}`}
                    >
                      {b.isPaid && <Check className="size-3.5" />}
                    </button>
                    <div className="min-w-0">
                      <p className={`truncate font-medium ${b.isPaid ? "line-through opacity-55" : ""}`}>
                        {b.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {b.isPaid
                          ? "Paid · excluded from Safe to Spend"
                          : b.dueInDays === 0
                            ? "Due today"
                            : b.dueInDays === 1
                              ? "Due tomorrow"
                              : `In ${b.dueInDays} days`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{money(b.amount)}</span>
                    <button
                      type="button"
                      onClick={() => deleteBill(key)}
                      aria-label={`Delete ${b.name}`}
                      className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* WHERE IT WENT THIS WEEK */}
        <Card title="Where it went this week">
          <p className="mb-4 font-display text-3xl font-bold tabular-nums">{money(weekTotal)}</p>
          <ul className="space-y-3">
            {week.map((w) => (
              <li key={w.bucket}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{w.bucket}</span>
                  <span className="tabular-nums">{money(w.total)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-accent"
                    style={{ width: `${weekTotal > 0 ? (w.total / weekTotal) * 100 : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        {/* MONEY FORECAST CALENDAR (14-DAY DESKTOP GRID / WEEKLY MOBILE) */}
        <Card
          title="Money Forecast Calendar (14 days)"
          icon={<CalendarDays className="size-5" />}
          className="md:col-span-2"
          action={
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900">● Payday</span>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">▲ Bills</span>
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-900">■ Low/Overdraft Risk</span>
            </div>
          }
        >
          <p className="mb-4 text-sm text-muted-foreground">
            Lowest projected balance:{" "}
            <strong className={forecast.lowestBalance < 0 ? "text-destructive" : "text-foreground"}>
              {money(forecast.lowestBalance)}
            </strong>{" "}
            on {forecast.lowestDayLabel}. Tap any day to inspect events and risk contributors.
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
            {forecast.days.map((d) => {
              const dayCls =
                d.status === "red"
                  ? "border-red-300 bg-red-50 text-red-950"
                  : d.status === "green"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : d.status === "yellow"
                      ? "border-amber-300 bg-amber-50 text-amber-950"
                      : "border-border bg-background text-foreground";
              const isSelected = selectedDayOffset === d.dayOffset;

              return (
                <button
                  key={d.dayOffset}
                  type="button"
                  onClick={() => setSelectedDayOffset(d.dayOffset)}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all ${dayCls} ${isSelected ? "ring-2 ring-primary" : "hover:opacity-90"}`}
                >
                  <div className="flex w-full items-center justify-between text-[11px] font-semibold opacity-75">
                    <span>{d.weekdayLabel}</span>
                    <span>{d.dateLabel}</span>
                  </div>
                  <strong className="mt-1.5 text-sm font-extrabold tabular-nums">
                    {money(d.projectedBalance)}
                  </strong>
                  <span className="mt-1 line-clamp-1 text-[11px] opacity-85">
                    {d.events.length > 0
                      ? d.events.map((e) => e.label).join(", ")
                      : d.status === "red"
                        ? "⚠ Low cushion"
                        : "No bills"}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {selectedDay.weekdayLabel}, {selectedDay.dateLabel}
                </strong>
                <span className="font-bold tabular-nums">
                  End-of-day balance: {money(selectedDay.projectedBalance)}
                </span>
              </div>
              {selectedDay.events.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs">
                  {selectedDay.events.map((ev, idx) => (
                    <li key={idx} className="flex justify-between">
                      <span>{ev.label}</span>
                      <span className={ev.amount > 0 ? "font-semibold text-emerald-700" : "font-semibold"}>
                        {ev.amount > 0 ? `+${money(ev.amount)}` : `−${money(Math.abs(ev.amount))}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">No scheduled bills or deposits on this day.</p>
              )}
              {selectedDay.riskReason && (
                <p className="mt-2 text-xs font-semibold text-destructive">{selectedDay.riskReason}</p>
              )}
            </div>
          )}
        </Card>

        {/* WEEKLY AI RECAP */}
        <Card title="Weekly recap" icon={<Sparkles className="size-5" />}>
          {recap.data?.reply ? (
            <p className="leading-relaxed">{recap.data.reply}</p>
          ) : recap.data?.error ? (
            <p className="text-destructive">{recap.data.error}</p>
          ) : (
            <p className="text-muted-foreground">
              Your week in 10 seconds, written by your AI money buddy.
            </p>
          )}
          <button
            type="button"
            onClick={() => recap.mutate()}
            disabled={recap.isPending}
            className="mt-4 rounded-full bg-secondary px-5 py-2.5 text-sm font-semibold text-secondary-foreground disabled:opacity-60"
          >
            {recap.isPending ? "Writing your recap…" : recap.data ? "Refresh recap" : "Get my recap"}
          </button>
        </Card>

        {/* INTERACTIVE SAVINGS GOALS */}
        <Card
          title="Savings goals"
          action={
            <button
              type="button"
              onClick={() => setShowGoalForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground hover:opacity-90"
            >
              <Plus className="size-3.5" /> Add goal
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
              className="mb-4 grid gap-2 rounded-2xl border border-border bg-muted/40 p-3 text-sm"
            >
              <input
                required
                placeholder="Goal name (e.g. Textbooks)"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Target ($)"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  className="rounded-xl border border-input bg-background px-3 py-2"
                />
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Saved so far ($)"
                  value={goalSaved}
                  onChange={(e) => setGoalSaved(e.target.value)}
                  className="rounded-xl border border-input bg-background px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="justify-self-end rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                Save goal
              </button>
            </form>
          )}

          <ul className="space-y-4">
            {effectiveAccount.goals.map((g) => {
              const key = g.id ?? g.name;
              const pct = Math.min(100, Math.round((g.saved / g.target) * 100));
              return (
                <li key={key}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">
                      {g.name} <span className="text-xs text-muted-foreground">({pct}%)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {money(g.saved)} / {money(g.target)}
                      </span>
                      <button
                        type="button"
                        onClick={() => contributeToGoal(key, 10)}
                        className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground hover:opacity-90"
                      >
                        +$10
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteGoal(key)}
                        aria-label={`Delete ${g.name}`}
                        className="rounded-full p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 h-3 rounded-full bg-muted">
                    <div
                      className="h-3 rounded-full bg-primary transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* SUBSCRIPTION SPOTTER + 50/30/20 STARTER BUDGET */}
        <Card title="Sneaky subscription spotter" icon={<Repeat className="size-5" />}>
          <p className="mb-3 text-sm text-muted-foreground">
            {subs.items.length} recurring subscription{subs.items.length === 1 ? "" : "s"} totaling{" "}
            <strong className="text-foreground">{money(subs.monthlyTotal)}/mo</strong> (
            {money(subs.yearlyTotal)}/yr).
          </p>
          <ul className="divide-y divide-border text-sm">
            {subs.items.map((s) => (
              <li key={s.name} className="flex items-center justify-between py-2.5">
                <span className="font-medium">{s.name}</span>
                <span className="font-semibold tabular-nums">{money(s.monthlyAmount)}/mo</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Your starter budget (50/30/20)">
          <p className="mb-4 text-sm text-muted-foreground">
            Based on {money(effectiveAccount.monthlyIncome)}/month. Zero spreadsheet setup.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <BudgetTile label="Needs" sub="Rent, bills" amount={budget.needs} cls="bg-primary text-primary-foreground" />
            <BudgetTile label="Wants" sub="Food out, fun" amount={budget.wants} cls="bg-accent text-accent-foreground" />
            <BudgetTile label="Savings" sub="Goals, buffer" amount={budget.savings} cls="bg-lime text-emerald-950" />
          </div>
        </Card>

        {/* RECENT PURCHASES + ADD TRANSACTION + SANDBOX SYNC */}
        <Card
          title="Recent purchases"
          className="md:col-span-2"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={syncSandboxTransactions}
                disabled={sandboxSynced}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-60"
              >
                <Landmark className="size-3.5 text-primary" />
                {sandboxSynced ? "Test Bank Synced ✓" : "Sync Test Bank (Sandbox)"}
              </button>
              <button
                type="button"
                onClick={() => setShowTxForm((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground hover:opacity-90"
              >
                <Plus className="size-3.5" /> Add purchase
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
                  bucket: txBucket === "auto" ? undefined : txBucket,
                });
                setTxMerchant("");
                setTxAmount("");
                setTxBucket("auto");
                setShowTxForm(false);
              }}
              className="mb-4 grid gap-2 rounded-2xl border border-border bg-muted/40 p-3 text-sm sm:grid-cols-4"
            >
              <input
                required
                placeholder="Merchant (e.g. Domino's Pizza)"
                value={txMerchant}
                onChange={(e) => setTxMerchant(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-2 sm:col-span-2"
              />
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Amount ($)"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-2"
              />
              <div className="flex gap-2">
                <select
                  value={txBucket}
                  onChange={(e) => setTxBucket(e.target.value as Bucket | "auto")}
                  className="min-w-0 flex-1 rounded-xl border border-input bg-background px-2 py-2 text-xs"
                >
                  <option value="auto">Auto-sort (AI)</option>
                  {BUCKETS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <ul className="divide-y divide-border">
            {effectiveAccount.transactions.map((t) => (
              <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {t.merchant}{" "}
                    {t.id.startsWith("plaid-sbx-") && (
                      <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Test bank
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t.bucket}</span>{" "}
                    {t.daysAgo === 0 ? "Today" : t.daysAgo === 1 ? "Yesterday" : `${t.daysAgo} days ago`}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">−{money(t.amount)}</span>
                <button
                  type="button"
                  onClick={() => deleteTransaction(t.id)}
                  aria-label={`Delete ${t.merchant}`}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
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
    <section className={`rounded-3xl border border-border bg-card p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-bold">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function BudgetTile({ label, sub, amount, cls }: { label: string; sub: string; amount: number; cls: string }) {
  return (
    <div className={`rounded-2xl p-4 ${cls}`}>
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="font-display text-2xl font-bold tabular-nums">{money(amount)}</p>
      <p className="text-xs opacity-80">{sub}</p>
    </div>
  );
}
