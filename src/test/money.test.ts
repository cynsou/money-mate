import { describe, expect, it } from "vitest";
import {
  accountFor,
  buildAlerts,
  buildForecastCalendar,
  calculateSafeToSpendSummary,
  demoAccount,
  detectSubscriptions,
  safeToSpend,
  starterBudget,
} from "../lib/money";
import { autoBucketMerchant } from "../lib/userLedger";
import { cleanTextForSpeech } from "../lib/voiceAssistant";
import {
  buildCoachSkillInstructions,
  isNoUiSlopSkillQuery,
  NO_UI_SLOP_SKILL,
} from "../ai-coach/skills";
import { buildLocalCoachFallback } from "../lib/coach.server";

describe("safe to spend", () => {
  it("$500 balance with $480 rent due tomorrow leaves $20", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }])).toBe(20);
  });
  it("ignores bills due after the window or already paid", () => {
    expect(safeToSpend(500, [{ name: "Later", amount: 100, dueInDays: 30 }])).toBe(500);
    expect(safeToSpend(500, [{ name: "Paid Rent", amount: 480, dueInDays: 1, isPaid: true }])).toBe(
      500,
    );
  });
  it("assigns Green (>$100), Yellow ($0-$100), and Red (<$0) risk states accurately", () => {
    const green = calculateSafeToSpendSummary({ ...demoAccount, balance: 800 });
    expect(green.riskColor).toBe("green");
    expect(green.riskLabel).toBe("Healthy");

    const yellow = calculateSafeToSpendSummary({ ...demoAccount, balance: 590 });
    expect(yellow.riskColor).toBe("yellow");
    expect(yellow.riskLabel).toBe("Caution");

    const red = calculateSafeToSpendSummary({ ...demoAccount, balance: 400 });
    expect(red.riskColor).toBe("red");
    expect(red.shortfall).toBeGreaterThan(0);
  });
});

describe("watch out warnings", () => {
  it("warns when safe to spend drops below $50", () => {
    const a = {
      ...demoAccount,
      balance: 500,
      bills: [{ name: "Rent", amount: 480, dueInDays: 1 }],
    };
    expect(buildAlerts(a).some((x) => x.title === "Running low")).toBe(true);
  });
  it("no low-balance warning with plenty left", () => {
    const a = {
      ...demoAccount,
      balance: 2000,
      bills: [{ name: "Rent", amount: 480, dueInDays: 10 }],
    };
    expect(buildAlerts(a)).toHaveLength(0);
  });
});

describe("subscriptions, forecast calendar, and voice speech cleaner", () => {
  it("detects Spotify and Netflix subscriptions without double-counting", () => {
    const subs = detectSubscriptions(demoAccount);
    expect(subs.items.some((s) => s.name === "Netflix")).toBe(true);
    expect(subs.items.some((s) => s.name === "Spotify")).toBe(true);
    expect(subs.monthlyTotal).toBe(21.48);
  });

  it("builds a 14-day Money Forecast Calendar flagging red risk days", () => {
    const tightAccount = {
      ...demoAccount,
      balance: 500,
      bills: [{ name: "Rent", amount: 480, dueInDays: 1 }],
    };
    const cal = buildForecastCalendar(tightAccount, 14);
    expect(cal.days).toHaveLength(14);
    expect(cal.days[1]?.status).toBe("red");
    expect(cal.days[7]?.events.some((e) => e.kind === "income")).toBe(true);
  });

  it("auto-sorts merchants into student buckets and cleans voice TTS text", () => {
    expect(autoBucketMerchant("Spotify Student")).toBe("Subscriptions");
    expect(autoBucketMerchant("Campus Bookstore")).toBe("School");
    expect(cleanTextForSpeech("You spend **$21.48/mo** 👋")).toBe("You spend $21.48 per month");
  });
});

describe("50/30/20 starter budget", () => {
  it("splits income", () => {
    expect(starterBudget(1000)).toEqual({ needs: 500, wants: 300, savings: 200 });
  });
});

describe("which balance the app uses", () => {
  it("uses the sum of saved bank accounts when there are some", () => {
    expect(accountFor([100, 50.5], "Sam").account.balance).toBe(150.5);
    expect(accountFor([100], "Sam").isSample).toBe(false);
  });
  it("falls back to the sample account with no saved accounts", () => {
    expect(accountFor([], "Sam").isSample).toBe(true);
  });
});

describe("AI coach no-ui-slop skill integration", () => {
  it("loads the no-ui-slop skill markdown and enforces anti-slop coach instructions", () => {
    expect(NO_UI_SLOP_SKILL.name).toBe("no-ui-slop");
    expect(NO_UI_SLOP_SKILL.markdown).toContain("# No UI slop");
    expect(buildCoachSkillInstructions("Can I afford pizza?")).toContain(
      "Active skill — no-ui-slop",
    );
    expect(isNoUiSlopSkillQuery("How does the No UI slop skill work?")).toBe(true);
    expect(buildCoachSkillInstructions("Apply no-ui-slop review")).toContain("## 5. Review");
  });

  it("returns grounded, emoji-free fallback replies for both money and skill queries", () => {
    const spendReply = buildLocalCoachFallback(demoAccount, "Can I afford an $18 pizza tonight?");
    expect(spendReply).toContain("$18.00");
    expect(spendReply).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    const skillReply = buildLocalCoachFallback(demoAccount, "Tell me about the No UI slop skill");
    expect(skillReply).toContain("390px");
    expect(skillReply).toContain("1440px");
  });
});
