import { streamResponse, GatewayError, PaymentRequiredError, RateLimitError } from "@lovable.dev/ai-gateway";
import {
  accountContext,
  calculateSafeToSpendSummary,
  detectSubscriptions,
  money,
  spendingByBucket,
  upcomingBills,
  type Account,
} from "./money";

const systemFor = (account: Account) => `You are MoneyMate, a friendly, judgment-free money buddy for college students.
Answer in plain English, no jargon, 2-4 short sentences. Always ground answers in the user's numbers below.
"Safe to Spend" is what's left after upcoming bills and recurring charges; never tell them to spend more than that.
When asked about subscriptions, list each active subscription and the monthly/yearly total from the context.
Be warm, encouraging, and student-focused, like a smart campus friend texting back. Never give stock, crypto, or investment advice.

User's account right now:
${accountContext(account)}`;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Deterministic student-focused fallback reply using the exact same account numbers
 * so AI Coach and Weekly Recaps keep working seamlessly in local dev or if AI credits dip.
 */
export function buildLocalCoachFallback(account: Account, prompt: string): string {
  const q = prompt.toLowerCase();
  const sts = calculateSafeToSpendSummary(account);
  const week = spendingByBucket(account.transactions);
  const weekTotal = Math.round(week.reduce((s, b) => s + b.total, 0) * 100) / 100;
  const subs = detectSubscriptions(account);
  const dueSoon = upcomingBills(account.bills);

  if (/\b(10-second weekly recap|weekly recap)\b/.test(q)) {
    const topBucket = week[0];
    const nextBill = dueSoon[0];
    return [
      `This week you spent ${money(weekTotal)}${topBucket ? `, mostly on ${topBucket.bucket} (${money(topBucket.total)})` : ""}.`,
      nextBill
        ? `Next up is ${nextBill.name} (${money(nextBill.amount)} due in ${nextBill.dueInDays} day${nextBill.dueInDays === 1 ? "" : "s"}), leaving you ${money(sts.safeToSpend)} safe to spend.`
        : `Your upcoming two weeks are clear of bills, with ${money(sts.safeToSpend)} safe to spend!`,
      `Tiny tip: packing campus coffee twice this week saves ~${money(12)} toward your ${account.goals[0]?.name ?? "savings goal"}!`,
    ].join(" ");
  }

  if (/\b(stocks?|crypto|bitcoin|ethereum|etf|day trad)\b/.test(q)) {
    return `I stick to everyday student budgeting and cash flow rather than stock or crypto picks! Right now you have ${money(sts.safeToSpend)} safe to spend — want to put a few dollars toward ${account.goals[0]?.name ?? "a savings goal"} instead?`;
  }

  if (/\b(subscriptions?|recurring|streaming|memberships?)\b/.test(q)) {
    if (subs.items.length === 0) {
      return `Good news — I don't spot any active subscriptions right now, and you have ${money(sts.safeToSpend)} safe to spend!`;
    }
    const list = subs.items.map((s) => `${s.name} (${money(s.monthlyAmount)}/mo)`).join(", ");
    return `You have ${subs.items.length} active subscription${subs.items.length === 1 ? "" : "s"} totaling ${money(subs.monthlyTotal)}/mo (${money(subs.yearlyTotal)}/yr): ${list}. Pausing even one unused app during finals frees up easy pizza money!`;
  }

  if (/\b(can i afford|afford|pizza|coffee|concert|spend\s*\$?\d+)\b/.test(q)) {
    const match = prompt.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
    const estCost = match ? Number(match[1]) : /\bpizza\b/i.test(q) ? 18 : /\bcoffee\b/i.test(q) ? 6 : 20;
    const after = Math.round((sts.safeToSpend - estCost) * 100) / 100;
    if (after < 0) {
      return `Right now a ${money(estCost)} spend would put you ${money(Math.abs(after))} over your ${money(sts.safeToSpend)} Safe to Spend (since ${money(sts.totalReserved)} is spoken for by upcoming bills). Maybe raid the dorm kitchen tonight so rent stays stress-free!`;
    }
    if (after < 20) {
      return `It fits, but ${money(estCost)} would leave just ${money(after)} in Safe to Spend until payday. Maybe split it with a roommate so you keep a comfy buffer!`;
    }
    return `Yep, go for it! Spending around ${money(estCost)} still leaves you ${money(after)} safe to spend, with ${money(sts.totalReserved)} already set aside for upcoming bills.`;
  }

  if (/\b(this week|spend so much|spent so much|where did|where is my money)\b/.test(q)) {
    const topTwo = week
      .slice(0, 2)
      .map((w) => `${w.bucket} (${money(w.total)})`)
      .join(" and ");
    return `Over the last 7 days you spent ${money(weekTotal)}${topTwo ? `, led by ${topTwo}` : ""}. Totally normal when food or class costs stack up — after upcoming bills, you currently have ${money(sts.safeToSpend)} safe to spend.`;
  }

  return `Right now your Safe to Spend is ${money(sts.safeToSpend)} (${money(account.balance)} balance minus ${money(sts.totalReserved)} in upcoming bills and recurring charges), and you've spent ${money(weekTotal)} over the past 7 days. Ask me about any purchase, budget bucket, or subscription!`;
}

export async function askCoach(
  account: Account,
  prompt: string,
  history: ChatTurn[],
): Promise<{ reply: string; error?: string }> {
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: systemFor(account),
      input: [...history, { role: "user" as const, content: prompt }],
    });
    let reply = "";
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") reply += ev.delta;
    }
    const trimmed = reply.trim();
    if (trimmed) return { reply: trimmed };
    return { reply: buildLocalCoachFallback(account, prompt) };
  } catch (e) {
    console.warn("AI gateway unavailable, using deterministic MoneyMate fallback:", e);
    if (e instanceof PaymentRequiredError || e instanceof RateLimitError || e instanceof GatewayError) {
      return { reply: buildLocalCoachFallback(account, prompt) };
    }
    return { reply: buildLocalCoachFallback(account, prompt) };
  }
}
