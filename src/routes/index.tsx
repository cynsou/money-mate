import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MoneyMate — Know What's Safe to Spend in 5 Seconds" },
      {
        name: "description",
        content:
          "Subtract upcoming rent and bills from your checking balance so you know what is actually safe to spend.",
      },
      { property: "og:title", content: "MoneyMate — Know What's Safe to Spend in 5 Seconds" },
      {
        property: "og:description",
        content:
          "Subtract upcoming rent and bills from your checking balance so you know what is actually safe to spend.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const SAMPLE_DEDUCTIONS = [
  { label: "Checking balance today", amount: "$557.40", tone: "normal" as const },
  { label: "Rent (due tomorrow)", amount: "−$480.00", tone: "deduct" as const },
  { label: "Phone bill (due in 9 days)", amount: "−$45.00", tone: "deduct" as const },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    heading: "Verify your accounts with Plaid in seconds",
    detail:
      "Sign up and link your checking and savings accounts through Plaid Sandbox verification. Add or update more accounts on the same link anytime after logging in.",
  },
  {
    step: "02",
    heading: "Subtract the next 14 days of bills automatically",
    detail:
      "Your bank app shows $557.40 even when $480 rent leaves tomorrow. MoneyMate holds back unpaid bills and recurring subscriptions so your spendable cushion is honest.",
  },
  {
    step: "03",
    heading: "Ask before you tap your card",
    detail:
      "Type or speak a plain-English check like “Can I afford an $18 pizza tonight?” The coach checks your remaining buffer and flags low-balance days two weeks ahead.",
  },
];

function Landing() {
  return (
    <main id="main-content" className="mx-auto max-w-5xl px-5 pb-20 pt-8 sm:pt-12">
      <section className="grid items-start gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
        <div className="pt-2">
          <p className="inline-block rounded-lg border border-border bg-secondary px-3 py-1 text-xs font-semibold uppercase tracking-wider text-secondary-foreground">
            Built for college budgets
          </p>
          <h1 className="mt-4 text-4xl font-extrabold leading-[1.06] text-foreground sm:text-5xl lg:text-6xl">
            Know what is actually safe to spend before rent hits.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Bank balances hide bills that haven't cleared yet. MoneyMate subtracts your next two
            weeks of rent, utilities, and subscriptions into one honest number—plus a plain-English
            coach you can ask out loud.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Sign up &amp; connect bank with Plaid
            </Link>
            <Link
              to="/auth"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              Log in to my ledger
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Uses Plaid bank verification (Sandbox demo credentials supported)—MoneyMate never sees
            or stores your bank password.
          </p>
        </div>

        {/* Live-style ledger example instead of decorative blob card */}
        <aside
          aria-label="Sample student Safe to Spend calculation"
          className="rounded-2xl border border-border bg-card p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Safe to Spend · Next 14 days
              </p>
              <p className="mt-1 font-display text-5xl font-extrabold tabular-nums text-foreground">
                $32.40
              </p>
            </div>
            <span className="rounded-lg bg-status-caution-subtle px-3 py-1.5 text-xs font-semibold text-status-caution-subtle-foreground">
              Caution · Tight until payday
            </span>
          </div>

          <dl className="divide-y divide-border/70 py-2 text-sm">
            {SAMPLE_DEDUCTIONS.map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd
                  className={`font-semibold tabular-nums ${
                    row.tone === "deduct" ? "text-foreground" : "text-foreground"
                  }`}
                >
                  {row.amount}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 rounded-xl border border-border bg-muted/60 p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ask Coach preview
            </p>
            <p className="mt-1 font-semibold text-foreground">
              “Can I afford a $25 pizza tonight?”
            </p>
            <p className="mt-1.5 leading-relaxed text-muted-foreground">
              It fits mathematically, but leaves only{" "}
              <strong className="font-semibold text-foreground tabular-nums">$7.40</strong> until
              Friday's paycheck after rent and phone. Splitting an order keeps a safer cushion.
            </p>
          </div>
        </aside>
      </section>

      {/* Editorial 3-row ledger walkthrough instead of identical icon-title-sentence card grid */}
      <section
        aria-labelledby="how-it-works-heading"
        className="mt-16 border-t border-border pt-12"
      >
        <div className="max-w-2xl">
          <h2
            id="how-it-works-heading"
            className="text-2xl font-extrabold text-foreground sm:text-3xl"
          >
            How MoneyMate keeps you ahead of overdrafts
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Three connected views—your bill-adjusted balance, a 14-day cash-flow calendar, and a
            voice-ready coach grounded in the exact same math.
          </p>
        </div>

        <ol className="mt-8 divide-y divide-border rounded-2xl border border-border bg-card">
          {WORKFLOW_STEPS.map((item) => (
            <li
              key={item.step}
              className="grid gap-3 p-6 sm:grid-cols-[3.5rem_1fr_1.4fr] sm:items-baseline sm:gap-6"
            >
              <span className="font-display text-sm font-bold tabular-nums text-primary">
                {item.step}
              </span>
              <h3 className="text-lg font-bold text-foreground">{item.heading}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
