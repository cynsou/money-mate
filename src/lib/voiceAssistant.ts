/**
 * Browser-native Voice Pipeline for MoneyMate AI Coach:
 *   Voice Input (🎤) -> Browser Speech Recognition -> Existing AI Coach -> Browser Speech Synthesis (🔊)
 */

export interface VoiceListenSession {
  stop: () => void;
  abort: () => void;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return typeof (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) === "function";
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Cleans markdown symbols and shorthand units so Browser Speech Synthesis reads replies naturally. */
export function cleanTextForSpeech(rawText: string): string {
  return rawText
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\/mo\b/gi, " per month")
    .replace(/\/yr\b/gi, " per year")
    .replace(/\/month\b/gi, " per month")
    .replace(/\/year\b/gi, " per year")
    .replace(/~\$/g, "around $")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speech cancel edge cases
    }
  }
}

export function speakCoachReply(
  rawReply: string,
  callbacks?: { onStart?: () => void; onEnd?: () => void },
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const cleaned = cleanTextForSpeech(rawReply);
  if (!cleaned) return false;

  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.lang = "en-US";
  utterance.rate = 1.02;
  utterance.pitch = 1.0;

  const voices = window.speechSynthesis.getVoices?.() ?? [];
  const preferred = voices.find((v) =>
    /natural|aria|jenny|google us english|samantha/i.test(v.name),
  );
  if (preferred) utterance.voice = preferred;

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = () => callbacks?.onEnd?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

export function startVoiceListening(options: {
  lang?: string;
  onStart?: () => void;
  onInterimTranscript?: (transcript: string) => void;
  onFinalTranscript: (transcript: string) => void;
  onError?: (friendlyMessage: string) => void;
  onEnd?: () => void;
}): VoiceListenSession | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, any>;
  const Ctor = w["SpeechRecognition"] ?? w["webkitSpeechRecognition"];

  if (typeof Ctor !== "function") {
    options.onError?.("Voice input works best in Chrome, Edge, or Safari — or type below!");
    return null;
  }

  stopSpeaking();

  const rec = new Ctor();
  rec.lang = options.lang ?? "en-US";
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finalText = "";
  let interimText = "";
  let delivered = false;

  rec.onstart = () => options.onStart?.();

  rec.onresult = (event: any) => {
    let chunk = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i]?.[0]?.transcript ?? "";
      if (event.results[i]?.isFinal) finalText += text;
      else chunk += text;
    }
    interimText = `${finalText} ${chunk}`.trim();
    if (interimText) options.onInterimTranscript?.(interimText);

    if (finalText.trim() && !delivered) {
      delivered = true;
      options.onFinalTranscript(finalText.trim());
    }
  };

  rec.onerror = (event: any) => {
    if (event?.error === "aborted") return;
    const msg =
      event?.error === "not-allowed"
        ? "Microphone access is blocked. Allow mic permission in your browser bar, or type below!"
        : "Didn't catch that — tap the mic and try asking again!";
    options.onError?.(msg);
  };

  rec.onend = () => {
    if (!delivered && interimText.trim()) {
      delivered = true;
      options.onFinalTranscript(interimText.trim());
    }
    options.onEnd?.();
  };

  try {
    rec.start();
  } catch {
    options.onError?.("Microphone is busy — try tapping again in a second.");
    return null;
  }

  return {
    stop: () => {
      try {
        rec.stop();
      } catch {}
    },
    abort: () => {
      try {
        rec.abort();
      } catch {}
    },
  };
}
