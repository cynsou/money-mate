import { streamResponse, GatewayError, PaymentRequiredError, RateLimitError } from "@lovable.dev/ai-gateway";
import { accountContext, type Account } from "./money";

const systemFor = (account: Account) => `You are MoneyMate, a friendly, judgment-free money buddy for college students.
Answer in plain English, no jargon, 2-4 short sentences. Always ground answers in the user's numbers below.
"Safe to Spend" is what's left after upcoming bills; never tell them to spend more than that.
Be warm and honest, like a smart friend texting back. Never give investment advice.

User's account right now:
${accountContext(account)}`;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export async function askCoach(account: Account, prompt: string, history: ChatTurn[]): Promise<{ reply: string; error?: string }> {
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
    return { reply: reply.trim() };
  } catch (e) {
    console.error("coach error", e);
    if (e instanceof PaymentRequiredError) return { reply: "", error: "The AI coach is out of credits right now." };
    if (e instanceof RateLimitError) return { reply: "", error: "Lots of questions at once — try again in a minute." };
    if (e instanceof GatewayError) return { reply: "", error: "The coach couldn't answer just now. Try again." };
    throw e;
  }
}
