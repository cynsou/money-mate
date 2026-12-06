import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TransactionDatePicker } from "@/components/TransactionDatePicker";
import { profileQuery, transactionsQuery, TRANSACTIONS_PAGE_SIZE } from "@/lib/accounts";
import { displayDate, todayDate, transactionBounds, transactionFilters } from "@/lib/dates";
import { money } from "@/lib/money";

export const Route = createFileRoute("/_authenticated/transactions")({
  validateSearch: transactionFilters,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const profile = await context.queryClient.ensureQueryData(profileQuery);
    await context.queryClient.ensureQueryData(transactionsQuery(deps, todayDate(profile?.timezone)));
  },
  head: () => ({ meta: [
    { title: "Transactions — MoneyMate" },
    { name: "description", content: "Review your MoneyMate transaction history by date, from the last 30 days to all time." },
    { property: "og:title", content: "Transactions — MoneyMate" },
    { property: "og:description", content: "Review your MoneyMate transaction history by date, from the last 30 days to all time." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "robots", content: "noindex" },
  ] }),
  errorComponent: TransactionsError,
  notFoundComponent: () => <main className="mx-auto max-w-5xl px-5">Transaction history not found.</main>,
  component: Transactions,
});

function TransactionsError({ error }: { error: unknown }) {
  const router = useRouter();
  return <main className="mx-auto max-w-5xl px-5"><h1 className="text-3xl font-bold">Transactions</h1><p role="alert" className="my-4 text-destructive">{error instanceof Error ? error.message : "Couldn't load transactions."}</p><Button variant="outline" onClick={() => router.invalidate()}>Try again</Button></main>;
}

function Transactions() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: profile } = useSuspenseQuery(profileQuery);
  const today = todayDate(profile?.timezone);
  const bounds = transactionBounds(filters, today);
  const defaultBounds = transactionBounds({ period: "30", page: 1 }, today);
  const from = bounds.from ?? defaultBounds.from ?? today;
  const to = bounds.to ?? today;
  const invalidRange = from > to && filters.period === "custom";
  const { data } = useSuspenseQuery(transactionsQuery(filters, today));
  const pages = Math.max(1, Math.ceil(data.count / TRANSACTIONS_PAGE_SIZE));
  return (
    <main className="mx-auto max-w-5xl px-5 pb-20">
      <div className="mb-6 flex items-center gap-3"><ReceiptText className="size-7 text-primary" /><h1 className="text-4xl font-extrabold">Transactions</h1></div>
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1" aria-label="Transaction date filter">
          {([['30', 'Last 30 days'], ['all', 'All time'], ['custom', 'Custom dates']] as const).map(([period, label]) => <Button key={period} variant={filters.period === period ? "secondary" : "ghost"} aria-pressed={filters.period === period} onClick={() => navigate({ search: { period, page: 1, ...(period === "custom" ? { from, to } : {}) } })}>{label}</Button>)}
        </div>
        <div className="grid w-full max-w-md grid-cols-2 gap-3">
          <TransactionDatePicker label="From date" value={from} onChange={(value) => navigate({ search: { period: "custom", from: value, to, page: 1 } })} />
          <TransactionDatePicker label="To date" value={to} onChange={(value) => navigate({ search: { period: "custom", from, to: value, page: 1 } })} />
        </div>
      </div>
      {invalidRange && <p role="alert" className="mb-4 text-sm text-destructive">The start date must be on or before the end date.</p>}
      <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
        <p>{data.count} transaction{data.count === 1 ? "" : "s"}</p>
        <p>{filters.period === "all" ? "All dates" : `${displayDate(from)} – ${displayDate(to)}`}</p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm" aria-label="Transactions">
          <thead className="border-b border-border bg-muted"><tr><th className="px-4 py-3 font-semibold">Date</th><th className="px-4 py-3 font-semibold">Transaction</th><th className="hidden px-4 py-3 font-semibold sm:table-cell">Category</th><th className="px-4 py-3 text-right font-semibold">Amount</th></tr></thead>
          <tbody className="divide-y divide-border">
            {data.rows.map((row) => <tr key={row.id}><td className="px-4 py-4"><time dateTime={row.entry_date ?? undefined}>{row.entry_date ? displayDate(row.entry_date) : "—"}</time></td><td className="max-w-64 break-words px-4 py-4"><span className="font-medium">{row.name}</span>{row.is_test && <span className="mt-1 block text-xs text-muted-foreground">Test data</span>}<span className="mt-1 block text-xs text-muted-foreground sm:hidden">{row.bucket}</span></td><td className="hidden px-4 py-4 text-muted-foreground sm:table-cell">{row.bucket}</td><td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums">−{money(row.amount, profile?.currency)}</td></tr>)}
            {data.rows.length === 0 && <tr><td colSpan={4} className="px-4 py-12 text-center text-muted-foreground">{invalidRange ? "Choose a valid date range." : "No transactions in this date range."}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Page {filters.page} of {pages}</p>
        <div className="flex gap-2"><Button variant="outline" disabled={filters.page <= 1} onClick={() => navigate({ search: { ...filters, page: filters.page - 1 } })}><ArrowLeft />Previous</Button><Button variant="outline" disabled={filters.page >= pages} onClick={() => navigate({ search: { ...filters, page: filters.page + 1 } })}>Next<ArrowRight /></Button></div>
      </div>
    </main>
  );
}