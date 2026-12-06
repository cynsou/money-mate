import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { askCoach } from "./coach.server";
import { accountFor, financialPreferences, primaryBudget } from "./money";
import { todayDate } from "./dates";
import { accountFor, type Account } from "./money";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) });

const bucketEnum = z.enum(["Rent", "Food", "Fun", "Transport", "Subscriptions", "School"]);

async function loadAccount(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const [{ data: accts, error: accountsError }, { data: prof, error: profileError }, { data: goals, error: goalsError }, { data: entries, error: entriesError }, { data: budgets, error: budgetsError }] = await Promise.all([
    context.supabase.from("bank_accounts").select("balance, account_type, is_test").order("created_at").order("id").limit(1000),
    context.supabase
      .from("profiles")
      .select("display_name, currency, timezone, safety_buffer")
      .eq("id", context.userId)
      .maybeSingle(),
    context.supabase.from("savings_goals").select("name, saved, target").order("created_at").order("id").limit(1000),
    context.supabase.from("financial_entries").select("id, kind, name, amount, day_offset, bucket, is_test, entry_date").order("entry_date", { ascending: false }).order("id").limit(1000),
    context.supabase.from("budgets").select("id, name, monthly_income, needs, wants, savings, is_primary, is_test").eq("is_primary", true).limit(1),
  ]);
  if (accountsError || profileError || entriesError || budgetsError) throw new Error("Couldn't load your account data. Please try again.");
  if (goalsError) throw new Error("Couldn't load your savings goals. Please try again.");
  const accounts = (accts ?? []).map((a) => ({ balance: Number(a.balance), account_type: a.account_type, is_test: a.is_test }));
  return accountFor(accounts, prof?.display_name ?? "", {
    ...financialPreferences(entries ?? [], todayDate(prof?.timezone)),
    budget: primaryBudget(budgets ?? []),
    safetyBuffer: Number(prof?.safety_buffer ?? 50),
    currency: prof?.currency ?? "USD",
    timezone: prof?.timezone ?? "America/New_York",
    goals: (goals ?? []).map((goal) => ({ name: goal.name, saved: Number(goal.saved), target: Number(goal.target) })),
  }).account;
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
