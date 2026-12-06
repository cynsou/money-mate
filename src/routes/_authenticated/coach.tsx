import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Mic, RotateCcw, Send, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import { NO_UI_SLOP_SKILL } from "../../ai-coach/skills";
import { askMoneyCoach } from "../../lib/coach.functions";
import {
  accountFor,
  calculateSafeToSpendSummary,
  detectSubscriptions,
  money,
  safeToSpend,
  upcomingBills,
} from "../../lib/money";

import { useSuspenseQuery } from "@tanstack/react-query";

import {
  bankAccountsQuery,
  profileQuery,
  savingsGoalsQuery,
  financialEntriesQuery,
} from "../../lib/accounts";

import { useUserLedger } from "../../lib/userLedger";

import {
  isSpeechRecognitionSupported,
  speakCoachReply,
  startVoiceListening,
  stopSpeaking,
  type VoiceListenSession,
} from "../../lib/voiceAssistant";

export const Route = createFileRoute("/_authenticated/coach")({
  head: () => ({
    meta: [
      { title: "Ask Coach — MoneyMate" },
      {
        name: "description",
        content:
          "Ask plain-English money questions by voice or text grounded in your upcoming bills and balance.",
      },
      { property: "og:title", content: "Ask Coach — MoneyMate" },
      {
        property: "og:description",
        content:
          "Ask plain-English money questions by voice or text grounded in your upcoming bills and balance.",
      },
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
  "Can I afford an $18 pizza tonight?",
  "Where did my money go this week?",
  "What active subscriptions am I paying for?",
  "Give me my 10-second weekly recap",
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
  const { account } = useUserLedger(
    profile?.id,
    accounts.map((x) => x.balance),
    profile?.displayName ?? "",
  );

  const sts = calculateSafeToSpendSummary(account);
  const subs = detectSubscriptions(account);
  const nextBill = upcomingBills(account.bills)[0];

  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);

  const listenSessionRef = useRef<VoiceListenSession | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      listenSessionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (turns.length > 0) {
      endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [turns.length, isListening]);

  const ask = useServerFn(askMoneyCoach);
  const m = useMutation({
    mutationFn: (payload: { prompt: string; triggeredByVoice?: boolean }) =>
      ask({
        data: {
          prompt: payload.prompt,
          history: turns.slice(-20),
          ledger: {
            bills: account.bills,
            transactions: account.transactions,
            goals: account.goals,
            monthlyIncome: account.monthlyIncome,
          },
        },
      }),
  });

  function speakOutLoud(replyText: string) {
    speakCoachReply(replyText, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  }

  function send(prompt: string, triggeredByVoice = false) {
    const p = prompt.trim();
    if (!p || m.isPending) return;
    setError(null);
    setLastFailedPrompt(null);
    setVoiceBanner(null);
    stopSpeaking();
    setIsSpeaking(false);
    setText("");
    setTurns((t) => [...t, { role: "user", content: p }]);
    m.mutate(
      { prompt: p, triggeredByVoice },
      {
        onSuccess: (r) => {
          if (r.error) {
            setError(r.error);
            setLastFailedPrompt(p);
            setText(p);
            setTurns((t) => t.slice(0, -1));
          } else {
            setTurns((t) => [...t, { role: "assistant", content: r.reply }]);
            if (triggeredByVoice || voiceEnabled) {
              speakOutLoud(r.reply);
            }
          }
        },
        onError: () => {
          setError("Couldn't reach MoneyMate right now. Your question is still in the box below.");
          setLastFailedPrompt(p);
          setText(p);
          setTurns((t) => t.slice(0, -1));
        },
      },
    );
  }

  function clearConversation() {
    stopSpeaking();
    setIsSpeaking(false);
    setError(null);
    setLastFailedPrompt(null);
    setTurns([]);
  }

  function toggleMic() {
    if (isListening) {
      listenSessionRef.current?.stop();
      setIsListening(false);
      setVoiceBanner(null);
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      setVoiceBanner(
        "Browser voice input requires Chrome, Edge, or Safari. Type your question below instead.",
      );
      return;
    }

    setVoiceEnabled(true);
    setVoiceBanner("Listening now — ask e.g. “Can I afford an $18 pizza tonight?”");

    listenSessionRef.current = startVoiceListening({
      onStart: () => setIsListening(true),
      onInterimTranscript: (interim) => setText(interim),
      onFinalTranscript: (finalSpoken) => {
        setIsListening(false);
        setVoiceBanner(null);
        send(finalSpoken, true);
      },
      onError: (msg) => {
        setIsListening(false);
        setVoiceBanner(msg);
      },
      onEnd: () => setIsListening(false),
    });
  }

  function toggleVoiceOutput() {
    if (voiceEnabled || isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
    }
    setVoiceEnabled((v) => !v);
  }

  const riskBadgeCls =
    sts.riskColor === "green"
      ? "bg-status-safe-subtle text-status-safe-subtle-foreground"
      : sts.riskColor === "yellow"
        ? "bg-status-caution-subtle text-status-caution-subtle-foreground"
        : "bg-status-risk-subtle text-status-risk-subtle-foreground";

  return (
    <main id="main-content" className="mx-auto flex max-w-2xl flex-col px-5 pb-16 pt-6 sm:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-foreground sm:text-4xl">Ask MoneyMate</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            Answers use your live balance, upcoming 14-day bills, and recent spending.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={clearConversation}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Trash2 className="size-3.5" /> Clear chat
            </button>
          )}
          <button
            type="button"
            onClick={toggleVoiceOutput}
            aria-pressed={voiceEnabled}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
          >
            {voiceEnabled ? (
              <Volume2 className="size-4 text-primary" />
            ) : (
              <VolumeX className="size-4 text-muted-foreground" />
            )}
            {isSpeaking ? "Speaking…" : voiceEnabled ? "Spoken replies on" : "Spoken replies muted"}
          </button>
        </div>
      </div>

      {/* Live ledger context bar */}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className={`rounded-lg px-3 py-1.5 tabular-nums ${riskBadgeCls}`}>
          Safe to Spend: {money(sts.safeToSpend)} ({sts.riskLabel})
        </span>
        <span className="rounded-lg border border-border bg-card px-3 py-1.5 tabular-nums text-muted-foreground">
          {subs.items.length} subscription{subs.items.length === 1 ? "" : "s"} ·{" "}
          {money(subs.monthlyTotal)}/mo
        </span>
        <span
          title={NO_UI_SLOP_SKILL.description}
          className="rounded-lg border border-border bg-muted px-2.5 py-1.5 text-muted-foreground"
        >
          Skill: {NO_UI_SLOP_SKILL.name}
        </span>
      </div>

      {/* Tap-to-ask starter prompts (44px touch targets) */}
      <div
        className="mt-5 flex flex-wrap gap-2"
        role="group"
        aria-label="Suggested student questions"
      >
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={m.isPending}
            onClick={() => send(s)}
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-3.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {voiceBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${
            isListening
              ? "border-destructive/40 bg-status-risk-subtle text-status-risk-subtle-foreground"
              : "border-border bg-muted text-foreground"
          }`}
        >
          {voiceBanner}
        </div>
      )}

      {/* Conversation history & states */}
      <section aria-label="Conversation" className="mt-6 flex min-h-[34vh] flex-col gap-3">
        {turns.length === 0 && !m.isPending && (
          <div className="rounded-2xl border border-border bg-card p-5 text-sm">
            <p className="font-semibold text-foreground">
              Ready to check a purchase against your ledger
            </p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              Right now you have{" "}
              <strong className="font-semibold text-foreground tabular-nums">
                {money(account.balance)}
              </strong>{" "}
              in checking and{" "}
              <strong className="font-semibold text-foreground tabular-nums">
                {money(sts.totalReserved)}
              </strong>{" "}
              reserved for upcoming bills
              {nextBill
                ? ` (next: ${nextBill.name}, ${money(nextBill.amount)} due ${nextBill.dueInDays === 0 ? "today" : nextBill.dueInDays === 1 ? "tomorrow" : `in ${nextBill.dueInDays} days`})`
                : ""}
              . Pick a question above, type an exact dollar amount below, or use the microphone.
            </p>
          </div>
        )}

        {turns.map((t, i) => (
          <article
            key={i}
            className={`max-w-[90%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed sm:max-w-[85%] ${
              t.role === "user"
                ? "self-end rounded-br-sm bg-primary text-primary-foreground"
                : "self-start rounded-bl-sm border border-border bg-card text-card-foreground"
            }`}
          >
            <p className="whitespace-pre-wrap break-words">{t.content}</p>
            {t.role === "assistant" && (
              <div className="mt-2.5 flex items-center">
                <button
                  type="button"
                  onClick={() => speakOutLoud(t.content)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <Volume2 className="size-3.5" /> Read reply aloud
                </button>
              </div>
            )}
          </article>
        ))}

        {m.isPending && (
          <div
            role="status"
            aria-live="polite"
            className="self-start rounded-2xl border border-border bg-card px-4 py-3 text-sm font-medium text-muted-foreground"
          >
            Checking your balance and upcoming bills…
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-status-risk-subtle p-4 text-sm text-status-risk-subtle-foreground"
          >
            <p className="font-medium">{error}</p>
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={() => send(lastFailedPrompt)}
                disabled={m.isPending}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <RotateCcw className="size-3.5" /> Retry question
              </button>
            )}
          </div>
        )}

        <div ref={endOfMessagesRef} />
      </section>

      {/* Sticky accessible composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="sticky bottom-4 mt-6 flex items-center gap-2 rounded-2xl border border-border bg-card p-2 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background"
      >
        <button
          type="button"
          onClick={toggleMic}
          disabled={m.isPending}
          aria-pressed={isListening}
          aria-label={isListening ? "Stop voice input" : "Speak your question"}
          title={isListening ? "Stop voice input" : "Speak your question"}
          className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors ${
            isListening
              ? "bg-destructive text-destructive-foreground"
              : "bg-secondary text-secondary-foreground hover:opacity-90"
          }`}
        >
          {isListening ? <Square className="size-4" /> : <Mic className="size-4" />}
        </button>

        <label htmlFor="coach-question-input" className="sr-only">
          Ask MoneyMate a question
        </label>
        <input
          id="coach-question-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            isListening
              ? "Listening… speak your question"
              : "Ask e.g. Can I afford $25 groceries today?"
          }
          className="min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground/80 focus-visible:outline-none"
        />

        <button
          type="submit"
          disabled={m.isPending || !text.trim()}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Send className="size-4" />
          <span>Ask</span>
        </button>
      </form>
    </main>
  );
}
