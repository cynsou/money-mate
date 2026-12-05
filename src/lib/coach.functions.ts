import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { askCoach } from "./coach.server";
import { accountFor, financialPreferences, primaryBudget } from "./money";
import { todayDate } from "./dates";

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) });

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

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
}

export const askMoneyCoach = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ prompt: z.string().min(1).max(1000), history: z.array(turn).max(20) }).parse(d),
  )
  .handler(async ({ data, context }) =>
    askCoach(await loadAccount(context), data.prompt, data.history),
  );

export const getWeeklyRecap = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    askCoach(
      await loadAccount(context),
      "Give me my 10-second weekly recap: exactly 3 short sentences covering where my money went this week, what's coming up, and one tiny tip.",
      [],
    ),
  );
