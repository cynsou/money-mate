import {
  streamResponse,
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
} from "@lovable.dev/ai-gateway";
import {
  buildCoachSkillInstructions,
  buildNoUiSlopFallbackReply,
  isNoUiSlopSkillQuery,
  NO_UI_SLOP_SKILL,
} from "../ai-coach/skills";
import {
  accountContext,
  calculateSafeToSpendSummary,
  detectSubscriptions,
  money,
  spendingByBucket,
  upcomingBills,
  type Account,
} from "./money";

export { NO_UI_SLOP_SKILL };

const systemFor = (
  account: Account,
  prompt: string,
) => `You are MoneyMate, a calm, judgment-free money buddy for college students.
Answer in plain English, no jargon, 2-4 short sentences. Always ground answers in the user's numbers below.
"Safe to Spend" is what's left after upcoming bills and recurring charges; never tell them to spend more than that.
When asked about subscriptions, list each active subscription and the monthly/yearly total from the context.
Be warm, direct, and student-focused, like a practical campus friend texting back. Never give stock, crypto, or investment advice.

${buildCoachSkillInstructions(prompt)}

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
  if (isNoUiSlopSkillQuery(prompt)) {
    return buildNoUiSlopFallbackReply();
  }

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
        ? `Next up is ${nextBill.name} (${money(nextBill.amount)} due in ${nextBill.dueInDays} day${nextBill.dueInDays === 1 ? "" : "s"}), leaving ${money(sts.safeToSpend)} safe to spend.`
        : `No unpaid bills are due in the next 14 days, leaving ${money(sts.safeToSpend)} safe to spend.`,
      account.goals[0]
        ? `Making coffee at home twice this week frees about ${money(12)} toward ${account.goals[0].name} (${money(account.goals[0].saved)} of ${money(account.goals[0].target)} saved).`
        : `Making coffee at home twice this week keeps an extra ${money(12)} in your buffer.`,
    ].join(" ");
  }

  if (/\b(stocks?|crypto|bitcoin|ethereum|etf|day trad)\b/.test(q)) {
    return `MoneyMate sticks to everyday student cash flow and upcoming bills rather than stock or crypto picks. Right now you have ${money(sts.safeToSpend)} safe to spend${account.goals[0] ? ` — you could move $10 toward ${account.goals[0].name} on your dashboard` : ""}.`;
  }

  if (/\b(subscriptions?|recurring|streaming|memberships?)\b/.test(q)) {
    if (subs.items.length === 0) {
      return `No active recurring subscriptions are showing in your bills or recent purchases, and your Safe to Spend is ${money(sts.safeToSpend)}.`;
    }
    const list = subs.items.map((s) => `${s.name} (${money(s.monthlyAmount)}/mo)`).join(", ");
    return `You have ${subs.items.length} active subscription${subs.items.length === 1 ? "" : "s"} totaling ${money(subs.monthlyTotal)}/mo (${money(subs.yearlyTotal)}/yr): ${list}. Pausing one unused plan during finals puts that monthly charge straight back into Safe to Spend.`;
  }

  if (/\b(can i afford|afford|pizza|coffee|concert|spend\s*\$?\d+)\b/.test(q)) {
    const match = prompt.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
    const estCost = match
      ? Number(match[1])
      : /\bpizza\b/i.test(q)
        ? 18
        : /\bcoffee\b/i.test(q)
          ? 6
          : 20;
    const after = Math.round((sts.safeToSpend - estCost) * 100) / 100;
    if (after < 0) {
      return `Hold off on a ${money(estCost)} spend right now — it puts you ${money(Math.abs(after))} past your ${money(sts.safeToSpend)} Safe to Spend because ${money(sts.totalReserved)} is reserved for upcoming bills. Eating from groceries tonight keeps rent and bills covered.`;
    }
    if (after < 20) {
      return `A ${money(estCost)} purchase fits mathematically, but it leaves only ${money(after)} in Safe to Spend after ${money(sts.totalReserved)} in upcoming bills. Splitting the cost with a roommate keeps a safer cushion until payday.`;
    }
    return `Yes, ${money(estCost)} fits comfortably. You will still have ${money(after)} safe to spend, with ${money(sts.totalReserved)} already reserved for upcoming bills and subscriptions.`;
  }

  if (/\b(this week|spend so much|spent so much|where did|where is my money)\b/.test(q)) {
    if (week.length === 0) {
      return `You have $0.00 in logged purchases over the past 7 days, and your Safe to Spend is ${money(sts.safeToSpend)} after ${money(sts.totalReserved)} in upcoming obligations.`;
    }
    const topTwo = week
      .slice(0, 2)
      .map((w) => `${w.bucket} (${money(w.total)})`)
      .join(" and ");
    return `Over the last 7 days you spent ${money(weekTotal)}, led by ${topTwo}. After setting aside ${money(sts.totalReserved)} for upcoming bills, you have ${money(sts.safeToSpend)} safe to spend.`;
  }

  return `Your Safe to Spend is ${money(sts.safeToSpend)} (${money(account.balance)} balance minus ${money(sts.totalReserved)} in upcoming bills and recurring charges), with ${money(weekTotal)} spent over the past 7 days. Ask about a specific dollar amount, spending bucket, or subscription.`;
}

export async function askCoach(
  account: Account,
  prompt: string,
  history: ChatTurn[],
): Promise<{ reply: string; error?: string }> {
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: systemFor(account, prompt),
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
    if (
      e instanceof PaymentRequiredError ||
      e instanceof RateLimitError ||
      e instanceof GatewayError
    ) {
      return { reply: buildLocalCoachFallback(account, prompt) };
    }
    return { reply: buildLocalCoachFallback(account, prompt) };
  }
}
