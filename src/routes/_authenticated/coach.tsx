import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Send } from "lucide-react";
import { askMoneyCoach } from "../../lib/coach.functions";
import { accountFor, money, safeToSpend } from "../../lib/money";
import { useSuspenseQuery } from "@tanstack/react-query";
import { bankAccountsQuery, profileQuery, savingsGoalsQuery, financialEntriesQuery } from "../../lib/accounts";

export const Route = createFileRoute("/_authenticated/coach")({
  head: () => ({
    meta: [
      { title: "Ask MoneyMate — Your AI Money Buddy" },
      { name: "description", content: "Ask plain-English money questions and get honest, judgment-free answers." },
      { property: "og:title", content: "Ask MoneyMate — Your AI Money Buddy" },
      { property: "og:description", content: "Ask plain-English money questions and get honest, judgment-free answers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
      context.queryClient.ensureQueryData(savingsGoalsQuery),
      context.queryClient.ensureQueryData(financialEntriesQuery),
    ]),
  component: Coach,
});

type Turn = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Can I afford a $25 pizza tonight?",
  "Where did all my money go this week?",
  "How do I hit my Rainy Day Fund faster?",
];

function Coach() {
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: goals } = useSuspenseQuery(savingsGoalsQuery);
  const { data: financial } = useSuspenseQuery(financialEntriesQuery);
  const { account } = accountFor(accounts, profile?.displayName ?? "", {
    safetyBuffer: profile?.safetyBuffer ?? 50,
    currency: profile?.currency ?? "USD",
    timezone: profile?.timezone ?? "America/New_York",
    ...financial,
    goals,
  });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ask = useServerFn(askMoneyCoach);
  const m = useMutation({
    mutationFn: (prompt: string) => ask({ data: { prompt, history: turns.slice(-20) } }),
  });

  function send(prompt: string) {
    const p = prompt.trim();
    if (!p || m.isPending) return;
    setError(null);
    setText("");
    setTurns((t) => [...t, { role: "user", content: p }]);
    m.mutate(p, {
      onSuccess: (r) => {
        if (r.error) {
          setError(r.error);
          setText(p);
          setTurns((t) => t.slice(0, -1));
        } else setTurns((t) => [...t, { role: "assistant", content: r.reply }]);
      },
      onError: () => {
        setError("Something went wrong. Try again.");
        setText(p);
        setTurns((t) => t.slice(0, -1));
      },
    });
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-col px-5 pb-10">
      <h1 className="text-4xl font-extrabold">Ask MoneyMate</h1>
      <p className="mt-2 text-muted-foreground">
        No judgment, no jargon. I know you have {money(safeToSpend(account.balance, account.bills, account.safetyBuffer), account.currency)} safe to spend after bills and your safety buffer.
      </p>

      <div className="mt-8 flex min-h-[40vh] flex-col gap-3">
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} className="rounded-full border border-border bg-card px-4 py-2 text-sm hover:bg-secondary">
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <div
            key={i}
            className={`max-w-[85%] rounded-3xl px-4 py-3 leading-relaxed ${t.role === "user" ? "self-end rounded-br-md bg-primary text-primary-foreground" : "self-start rounded-bl-md bg-card border border-border"}`}
          >
            {t.content}
          </div>
        ))}
        {m.isPending && <div className="self-start rounded-3xl border border-border bg-card px-4 py-3 text-muted-foreground">Thinking…</div>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="sticky bottom-4 mt-6 flex gap-2 rounded-full border border-border bg-card p-2 shadow-lg"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Can I afford…"
          aria-label="Your question"
          className="min-w-0 flex-1 bg-transparent px-4 outline-hidden"
        />
        <button type="submit" disabled={m.isPending || !text.trim()} aria-label="Send" className="rounded-full bg-primary p-3 text-primary-foreground disabled:opacity-50">
          <Send className="size-4" />
        </button>
      </form>
    </main>
  );
}
