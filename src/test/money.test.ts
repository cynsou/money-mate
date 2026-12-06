import { describe, expect, it } from "vitest";
import { accountFor, amountInput, buildAlerts, money, safeToSpend, starterBudget, demoAccount } from "../lib/money";

describe("amount display", () => {
  it("always shows two decimal digits", () => {
    expect(money(0.9)).toBe("$0.90");
    expect(money(80)).toBe("$80.00");
    expect(money(200.9)).toBe("$200.90");
    expect(money(200.9, "CAD")).toBe("CA$200.90");
  });

  it("editing fields start with two decimal digits", () => {
    expect(amountInput(0.9)).toBe("0.90");
    expect(amountInput(80)).toBe("80.00");
    expect(amountInput(200.9)).toBe("200.90");
  });
});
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
import {
  buildLinkTokenRequestBody,
  convertPlaidTransactionsForLedger,
  sealPlaidItem,
  toSupabaseBankAccountInputs,
  unsealPlaidItem,
} from "../lib/plaid.server";

describe("safe to spend", () => {
  it("$500 balance with $480 rent and the default $50 buffer leaves -$30", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }])).toBe(-30);
  });

  it("subtracts the user's chosen safety buffer", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }], 20)).toBe(0);
  });

  it("allows a zero buffer", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }], 0)).toBe(20);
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

  it("uses the user's custom buffer for warnings", () => {
    const a = { ...demoAccount, balance: 700, safetyBuffer: 200, bills: [{ name: "Rent", amount: 480, dueInDays: 10 }] };
    expect(buildAlerts(a).some((x) => x.title === "Running low")).toBe(false);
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
    expect(accountFor([{ balance: 100, account_type: "checking" }, { balance: 50.5, account_type: "credit" }], "Sam").account.balance).toBe(150.5);
    expect(accountFor([{ balance: 100, account_type: "checking" }], "Sam").isSample).toBe(false);
  });

  it("excludes every savings balance from Safe to Spend", () => {
    const { account } = accountFor([
      { balance: 1000, account_type: "checking" },
      { balance: 200.90, account_type: "savings" },
      { balance: 3000, account_type: "savings" },
    ], "Sam", { bills: demoAccount.bills });
    expect(account.balance).toBe(1000);
    expect(safeToSpend(account.balance, account.bills, account.safetyBuffer)).toBe(425);
  });

  it("uses zero rather than a sample balance when only savings accounts exist", () => {
    const { account, isSample } = accountFor([{ balance: 5000, account_type: "savings" }], "Sam", { bills: demoAccount.bills });
    expect(account.balance).toBe(0);
    expect(isSample).toBe(false);
    expect(safeToSpend(account.balance, account.bills, account.safetyBuffer)).toBe(-575);
  });

  it("keeps an initialized account empty rather than restoring samples", () => {
    const result = accountFor([], "Sam");
    expect(result.isSample).toBe(false);
    expect(result.account.balance).toBe(0);
    expect(result.account.bills).toEqual([]);
    expect(result.account.transactions).toEqual([]);
    expect(result.account.goals).toEqual([]);
    expect(result.account.monthlyIncome).toBe(0);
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

describe("Plaid verification, same-link update mode, and mock transaction sync", () => {
  it("seals and unseals Plaid item tokens bound to a single userId", async () => {
    const sealed = await sealPlaidItem("sandbox-secret-test", {
      userId: "user-123",
      itemId: "item-abc",
      accessToken: "access-sandbox-xyz",
      institutionName: "First Platypus Bank",
    });
    expect(sealed).not.toContain("access-sandbox-xyz");

    const opened = await unsealPlaidItem("sandbox-secret-test", "user-123", sealed);
    expect(opened.accessToken).toBe("access-sandbox-xyz");
    expect(opened.institutionName).toBe("First Platypus Bank");

    await expect(unsealPlaidItem("sandbox-secret-test", "other-user", sealed)).rejects.toThrow();
  });

  it("builds connect vs same-link account_selection_enabled update payloads", () => {
    const connectBody = buildLinkTokenRequestBody({ clientUserId: "u1" });
    expect(connectBody["products"]).toEqual(["transactions"]);
    expect(connectBody["access_token"]).toBeUndefined();

    const updateBody = buildLinkTokenRequestBody({
      clientUserId: "u1",
      accessToken: "access-sandbox-1",
    });
    expect(updateBody["access_token"]).toBe("access-sandbox-1");
    expect(updateBody["update"]).toEqual({ account_selection_enabled: true });
    expect(updateBody["products"]).toBeUndefined();
  });

  it("maps Plaid Sandbox depository accounts and mock transactions into student buckets", () => {
    const accounts = toSupabaseBankAccountInputs("First Platypus Bank", [
      {
        account_id: "acc-chk",
        name: "Plaid Checking",
        official_name: null,
        mask: "0000",
        type: "depository",
        subtype: "checking",
        balances: { available: 620.5, current: 640.5, iso_currency_code: "USD" },
      },
      {
        account_id: "acc-sav",
        name: "Plaid Savings",
        official_name: null,
        mask: "1111",
        type: "depository",
        subtype: "savings",
        balances: { available: 1200, current: 1200, iso_currency_code: "USD" },
      },
    ]);
    expect(accounts).toHaveLength(2);
    expect(accounts[0]?.account_type).toBe("checking");
    expect(accounts[1]?.account_type).toBe("savings");

    const ledgerTxs = convertPlaidTransactionsForLedger(
      [
        {
          transaction_id: "tx-rent",
          account_id: "acc-chk",
          amount: 480,
          date: "2026-12-04",
          name: "MAPLE APARTMENTS RENT",
          merchant_name: "Maple Apartments",
          pending: false,
          personal_finance_category: {
            primary: "RENT_AND_UTILITIES",
            detailed: "RENT_AND_UTILITIES_RENT",
          },
        },
        {
          transaction_id: "tx-sub",
          account_id: "acc-chk",
          amount: 10.99,
          date: "2026-12-03",
          name: "SPOTIFY USA",
          merchant_name: "Spotify",
          pending: false,
          personal_finance_category: {
            primary: "ENTERTAINMENT",
            detailed: "ENTERTAINMENT_MUSIC_AND_AUDIO",
          },
        },
      ],
      new Set(["acc-chk", "acc-sav"]),
      new Date("2026-12-05T12:00:00Z"),
    );
    expect(ledgerTxs).toHaveLength(2);
    expect(ledgerTxs[0]?.bucket).toBe("Rent");
    expect(ledgerTxs[1]?.bucket).toBe("Subscriptions");
    expect(ledgerTxs[1]?.isRecurring).toBe(true);
  });
});
