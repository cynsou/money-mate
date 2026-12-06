import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BankConnectionPanel } from "@/features/plaid";
import { bankAccountsQuery, profileQuery } from "../../lib/accounts";
import { money } from "../../lib/money";
import { useUserLedger } from "../../lib/userLedger";

export const Route = createFileRoute("/_authenticated/banks")({
  validateSearch: (s: Record<string, unknown>): { onboarding?: boolean } => {
    const raw = s["onboarding"];
    return raw === "1" || raw === 1 || raw === true || raw === "true" ? { onboarding: true } : {};
  },
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
    ]),
  head: () => ({
    meta: [
      { title: "Bank Accounts (Plaid) — MoneyMate" },
      {
        name: "description",
        content: "Verify, update, or add checking and savings accounts via Plaid Link.",
      },
      { property: "og:title", content: "Bank Accounts (Plaid) — MoneyMate" },
      {
        property: "og:description",
        content: "Verify, update, or add checking and savings accounts via Plaid Link.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BanksPage,
});

function BanksPage() {
  const search = Route.useSearch();
  const isOnboarding = Boolean(search.onboarding);
  const qc = useQueryClient();
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);

  const { sandboxSynced, syncSandboxTransactions, applyPlaidTransactions } = useUserLedger(
    profile?.id,
    accounts.map((x) => x.balance),
    profile?.displayName ?? "",
  );

  const removeAccount = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bankAccountsQuery.queryKey });
    },
  });

  const totalBalance =
    Math.round(accounts.reduce((sum, a) => sum + Number(a.balance), 0) * 100) / 100;

  return (
    <main id="main-content" className="mx-auto max-w-2xl space-y-6 px-5 pb-20 pt-6 sm:pt-8">
      {isOnboarding ? (
        <div className="rounded-2xl border border-primary/30 bg-status-safe-subtle p-5 text-status-safe-subtle-foreground">
          <ol
            aria-label="Sign-up steps"
            className="flex flex-wrap items-center gap-3 text-xs font-bold uppercase tracking-wider"
          >
            <li className="inline-flex items-center gap-1.5 opacity-80">
              <CheckCircle2 className="size-4" /> Step 1: Login created
            </li>
            <li aria-hidden="true" className="opacity-50">
              →
            </li>
            <li className="rounded-md bg-primary px-2.5 py-1 text-primary-foreground">
              Step 2: Connect bank via Plaid
            </li>
          </ol>
          <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">
            Connect your bank accounts with Plaid
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed opacity-90">
            Verify your checking and savings accounts below using your Plaid Sandbox demo user
            credentials so MoneyMate loads that user&apos;s mock balances and transactions.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold text-foreground sm:text-4xl">Bank Accounts</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Add new accounts, update account selection on your existing Plaid link, or refresh
              balances.
            </p>
          </div>
          {accounts.length > 0 && (
            <div className="rounded-xl border border-border bg-card px-4 py-2.5 text-right">
              <span className="block text-xs text-muted-foreground">Combined verified cash</span>
              <strong className="font-display text-lg font-bold tabular-nums text-foreground">
                {money(totalBalance)}
              </strong>
            </div>
          )}
        </div>
      )}

      <BankConnectionPanel
        supabase={supabase}
        userId={profile?.id}
        savedAccounts={accounts}
        onRemoveSingleAccount={(id) => removeAccount.mutate(id)}
        onTransactionsChanged={() => {
          void qc.invalidateQueries({ queryKey: bankAccountsQuery.queryKey });
        }}
        onPlaidTransactionsImported={applyPlaidTransactions}
        onFallbackSandboxSync={syncSandboxTransactions}
        sandboxSynced={sandboxSynced}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div className="text-sm">
          <p className="font-semibold text-foreground">
            {accounts.length > 0
              ? `${accounts.length} verified account${accounts.length === 1 ? "" : "s"} active in Safe to Spend`
              : "Want to explore the ledger before linking?"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {accounts.length > 0
              ? "You can return to Bank Accounts anytime from the top bar to add or update accounts on the same Plaid link."
              : "You can preview with sample numbers now and verify your bank via Plaid from the top bar whenever ready."}
          </p>
        </div>

        <Link
          to="/dashboard"
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 ${
            accounts.length > 0
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-background text-foreground hover:bg-secondary"
          }`}
        >
          <span>
            {accounts.length > 0 ? "Continue to Safe to Spend ledger" : "Preview sample ledger"}
          </span>
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </main>
  );
}
