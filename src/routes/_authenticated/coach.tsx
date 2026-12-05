import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Send, Volume2, VolumeX } from "lucide-react";
import { askMoneyCoach } from "../../lib/coach.functions";
import { calculateSafeToSpendSummary, detectSubscriptions, money } from "../../lib/money";
import { bankAccountsQuery, profileQuery } from "../../lib/accounts";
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
      { title: "Ask MoneyMate — Your AI Money Buddy" },
      { name: "description", content: "Ask plain-English money questions by voice or text and get honest, judgment-free answers." },
      { property: "og:title", content: "Ask MoneyMate — Your AI Money Buddy" },
      { property: "og:description", content: "Ask plain-English money questions by voice or text and get honest, judgment-free answers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bankAccountsQuery),
      context.queryClient.ensureQueryData(profileQuery),
    ]),
  component: Coach,
});

type Turn = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Can I afford pizza tonight?",
  "Why did I spend so much this week?",
  "Where is my money going?",
  "What subscriptions do I have?",
];

function Coach() {
  const { data: accounts } = useSuspenseQuery(bankAccountsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { account } = useUserLedger(
    profile?.id,
    accounts.map((x) => x.balance),
    profile?.displayName ?? "",
  );

  const sts = calculateSafeToSpendSummary(account);
  const subs = detectSubscriptions(account);

  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);

  const listenSessionRef = useRef<VoiceListenSession | null>(null);

  useEffect(() => {
    return () => {
      listenSessionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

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
          setError("Something went wrong. Try again.");
          setText(p);
          setTurns((t) => t.slice(0, -1));
        },
      },
    );
  }

  function toggleMic() {
    if (isListening) {
      listenSessionRef.current?.stop();
      setIsListening(false);
      setVoiceBanner(null);
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      setVoiceBanner("Voice input works in Chrome, Edge, or Safari — or type your question below!");
      return;
    }

    setVoiceEnabled(true);
    setVoiceBanner('Listening… try asking "Can I afford pizza tonight?"');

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
      ? "bg-emerald-100 text-emerald-900"
      : sts.riskColor === "yellow"
        ? "bg-amber-100 text-amber-900"
        : "bg-red-100 text-red-900";

  return (
    <main className="mx-auto flex max-w-2xl flex-col px-5 pb-14">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-4xl font-extrabold">Ask MoneyMate</h1>
          <p className="mt-2 text-muted-foreground">
            Talk or text — no judgment, no jargon.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleVoiceOutput}
          aria-pressed={voiceEnabled}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary"
        >
          {voiceEnabled ? <Volume2 className="size-4 text-primary" /> : <VolumeX className="size-4 text-muted-foreground" />}
          {isSpeaking ? "Speaking…" : voiceEnabled ? "Voice On" : "Muted"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
        <span className={`rounded-full px-3 py-1 ${riskBadgeCls}`}>
          Safe to Spend: {money(sts.safeToSpend)} ({sts.riskLabel})
        </span>
        <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
          {subs.items.length} subscriptions · {money(subs.monthlyTotal)}/mo
        </span>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" aria-label="Quick student questions">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={m.isPending}
            onClick={() => send(s)}
            className="rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {voiceBanner && (
        <div
          role="status"
          className={`mt-4 rounded-2xl border px-4 py-2.5 text-sm font-medium ${isListening ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-muted text-foreground"}`}
        >
          {voiceBanner}
        </div>
      )}

      <div className="mt-6 flex min-h-[36vh] flex-col gap-3">
        {turns.length === 0 && (
          <div className="rounded-3xl border border-dashed border-border bg-card/60 p-6 text-sm text-muted-foreground">
            Tap any question chip above, type below, or tap the <strong>microphone</strong> to ask MoneyMate out loud!
          </div>
        )}
        {turns.map((t, i) => (
          <div
            key={i}
            className={`max-w-[85%] rounded-3xl px-4 py-3 leading-relaxed ${t.role === "user" ? "self-end rounded-br-md bg-primary text-primary-foreground" : "self-start rounded-bl-md border border-border bg-card"}`}
          >
            <p>{t.content}</p>
            {t.role === "assistant" && (
              <button
                type="button"
                onClick={() => speakOutLoud(t.content)}
                className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <Volume2 className="size-3" /> Listen
              </button>
            )}
          </div>
        ))}
        {m.isPending && (
          <div className="self-start rounded-3xl border border-border bg-card px-4 py-3 text-muted-foreground">
            Checking your numbers…
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="sticky bottom-4 mt-6 flex items-center gap-2 rounded-full border border-border bg-card p-2 shadow-lg"
      >
        <button
          type="button"
          onClick={toggleMic}
          disabled={m.isPending}
          aria-pressed={isListening}
          aria-label={isListening ? "Stop voice input" : "Ask with voice"}
          title={isListening ? "Stop listening" : "Speak your question"}
          className={`rounded-full p-3 transition-colors ${isListening ? "animate-pulse bg-destructive text-destructive-foreground" : "bg-secondary text-secondary-foreground hover:opacity-90"}`}
        >
          {isListening ? <Square className="size-4" /> : <Mic className="size-4" />}
        </button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={isListening ? "Listening… speak your question" : "Ask e.g. Can I afford pizza tonight?"}
          aria-label="Your question"
          className="min-w-0 flex-1 bg-transparent px-2 outline-hidden"
        />
        <button
          type="submit"
          disabled={m.isPending || !text.trim()}
          aria-label="Send"
          className="rounded-full bg-primary p-3 text-primary-foreground disabled:opacity-50"
        >
          <Send className="size-4" />
        </button>
      </form>
    </main>
  );
}
