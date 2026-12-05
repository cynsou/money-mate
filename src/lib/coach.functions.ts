import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { askCoach } from "./coach.server";
import { accountFor, type Account } from "./money";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) });

const bucketEnum = z.enum(["Rent", "Food", "Fun", "Transport", "Subscriptions", "School"]);

const clientLedgerSchema = z
  .object({
    bills: z
      .array(
        z.object({
          id: z.string().optional(),
          name: z.string().max(80),
          amount: z.number().nonnegative(),
          dueInDays: z.number(),
          isPaid: z.boolean().optional(),
          isRecurring: z.boolean().optional(),
          category: bucketEnum.optional(),
        }),
      )
      .max(100),
    transactions: z
      .array(
        z.object({
          id: z.string(),
          merchant: z.string().max(100),
          amount: z.number().nonnegative(),
          daysAgo: z.number().nonnegative(),
          bucket: bucketEnum,
          isRecurring: z.boolean().optional(),
        }),
      )
      .max(250),
    goals: z
      .array(
        z.object({
          id: z.string().optional(),
          name: z.string().max(80),
          saved: z.number().nonnegative(),
          target: z.number().positive(),
        }),
      )
      .max(30),
    monthlyIncome: z.number().nonnegative().optional(),
  })
  .optional();

async function loadAccount(
  context: { supabase: SupabaseClient<Database>; userId: string },
  ledgerOverride?: z.infer<typeof clientLedgerSchema>,
): Promise<Account> {
  const [{ data: accts }, { data: prof }] = await Promise.all([
    context.supabase.from("bank_accounts").select("balance"),
    context.supabase.from("profiles").select("display_name").eq("id", context.userId).maybeSingle(),
  ]);
  const balances = (accts ?? []).map((a) => Number(a.balance));
  const base = accountFor(balances, prof?.display_name ?? "").account;

  if (!ledgerOverride) return base;
  return {
    ...base,
    bills: ledgerOverride.bills,
    transactions: ledgerOverride.transactions,
    goals: ledgerOverride.goals,
    monthlyIncome: ledgerOverride.monthlyIncome ?? base.monthlyIncome,
  };
}

export const askMoneyCoach = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        prompt: z.string().min(1).max(1000),
        history: z.array(turn).max(20),
        ledger: clientLedgerSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    askCoach(await loadAccount(context, data.ledger), data.prompt, data.history),
  );

export const getWeeklyRecap = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ledger: clientLedgerSchema }).optional().parse(d))
  .handler(async ({ data, context }) =>
    askCoach(
      await loadAccount(context, data?.ledger),
      "Give me my 10-second weekly recap: exactly 3 short sentences covering where my money went this week, what's coming up, and one tiny tip.",
      [],
    ),
  );
