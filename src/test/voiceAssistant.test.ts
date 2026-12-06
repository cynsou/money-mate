import { afterEach, describe, expect, it, vi } from "vitest";
import { pickEnglishVoice, speakCoachReply, stopSpeaking } from "../lib/voiceAssistant";

describe("pickEnglishVoice", () => {
  it("picks an English voice even when non-English Natural voices appear first", () => {
    const voices = [
      { name: "Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)", lang: "zh-CN" },
      { name: "Microsoft Elvira Online (Natural) - Spanish (Spain)", lang: "es-ES" },
      { name: "Microsoft Swara Online (Natural) - Hindi (India)", lang: "hi-IN" },
      { name: "Microsoft Libby Online (Natural) - English (United Kingdom)", lang: "en-GB" },
      { name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
    ];

    const picked = pickEnglishVoice(voices);
    expect(picked?.lang).toBe("en-US");
    expect(picked?.name).toContain("Aria");
  });

  it("falls back to other en-* locales when no en-US voice is available", () => {
    const voices = [
      { name: "Microsoft Xiaoxiao Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Elvira Online (Natural)", lang: "es-ES" },
      { name: "Microsoft Sonia Online (Natural) - English (United Kingdom)", lang: "en-GB" },
    ];

    const picked = pickEnglishVoice(voices);
    expect(picked?.lang).toBe("en-GB");
  });

  it("returns undefined when no English voices exist", () => {
    const voices = [
      { name: "Microsoft Xiaoxiao Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Alvaro Online (Natural)", lang: "es-ES" },
      { name: "Microsoft Swara Online (Natural)", lang: "hi-IN" },
    ];

    expect(pickEnglishVoice(voices)).toBeUndefined();
  });
});

describe("speakCoachReply", () => {
  afterEach(() => {
    stopSpeaking();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("leaves utterance.voice unset and keeps utterance.lang = 'en-US' when no English voice exists", () => {
    const spoken: Array<{ text: string; lang: string; voice: unknown }> = [];

    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      voice: unknown = undefined;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel: vi.fn(),
        getVoices: () => [
          { name: "Microsoft Xiaoxiao Online (Natural)", lang: "zh-CN" },
          { name: "Microsoft Elvira Online (Natural)", lang: "es-ES" },
        ],
        speak: (u: FakeUtterance) => spoken.push({ text: u.text, lang: u.lang, voice: u.voice }),
      },
    });

    expect(speakCoachReply("You have $32.40 safe to spend.")).toBe(true);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.lang).toBe("en-US");
    expect(spoken[0]?.voice).toBeUndefined();
  });

  it("waits once for voiceschanged when getVoices() is initially empty", () => {
    vi.useFakeTimers();
    const spoken: Array<{ lang: string; voice: { name: string; lang: string } | undefined }> = [];
    let voices: Array<{ name: string; lang: string }> = [];
    const listeners = new Map<string, () => void>();

    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      voice: { name: string; lang: string } | undefined = undefined;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel: vi.fn(),
        getVoices: () => voices,
        addEventListener: (event: string, cb: () => void) => listeners.set(event, cb),
        removeEventListener: (event: string) => listeners.delete(event),
        speak: (u: FakeUtterance) => spoken.push({ lang: u.lang, voice: u.voice }),
      },
    });

    expect(speakCoachReply("Yes, $18 fits your budget.")).toBe(true);
    expect(spoken).toHaveLength(0);

    voices = [
      { name: "Microsoft Xiaoxiao Online (Natural)", lang: "zh-CN" },
      { name: "Google US English", lang: "en-US" },
    ];
    listeners.get("voiceschanged")?.();

    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.lang).toBe("en-US");
    expect(spoken[0]?.voice?.name).toBe("Google US English");
  });
});
