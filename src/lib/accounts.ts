import { queryOptions } from "@tanstack/react-query";
import { financialPreferences } from "./money";
import { todayDate, transactionBounds, type TransactionFilters } from "./dates";
import { supabase } from "@/integrations/supabase/client";

export const bankAccountsQuery = queryOptions({
  queryKey: ["bank_accounts"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("bank_accounts")
      .select("id, bank_name, nickname, account_type, last4, balance, is_test")
      .order("created_at").order("id").limit(1000);
    if (error) throw error;
    return data.map((a) => ({ ...a, balance: Number(a.balance) }));
  },
});

export const savingsGoalsQuery = queryOptions({
  queryKey: ["savings_goals"],
  queryFn: async () => {
    const { data, error } = await supabase.from("savings_goals")
      .select("id, name, saved, target, is_test").order("created_at").order("id").limit(1000);
    if (error) throw error;
    return data.map((goal) => ({ ...goal, saved: Number(goal.saved), target: Number(goal.target) }));
  },
});

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, phone_number, currency, timezone, safety_buffer")
      .eq("id", u.user.id)
      .maybeSingle();
    if (error) throw error;
    return {
      id: u.user.id,
      email: u.user.email ?? "",
      displayName: data?.display_name ?? "",
      phoneNumber: data?.phone_number ?? "",
      currency: data?.currency ?? "USD",
      timezone: data?.timezone ?? "America/New_York",
      safetyBuffer: Number(data?.safety_buffer ?? 50),
    };
  },
});

export const financialEntriesQuery = queryOptions({
  queryKey: ["financial_entries"],
  queryFn: async () => {
    const { data, error } = await supabase.from("financial_entries")
      .select("id, kind, name, amount, day_offset, bucket, is_test, entry_date").order("entry_date", { ascending: false }).order("id").limit(1000);
    if (error) throw error;
    const { data: profile, error: profileError } = await supabase.from("profiles").select("timezone").limit(1).maybeSingle();
    if (profileError) throw profileError;
    return financialPreferences(data, todayDate(profile?.timezone));
  },
});

export const TRANSACTIONS_PAGE_SIZE = 50;
export function transactionsQuery(filters: TransactionFilters, today: string) {
  const bounds = transactionBounds(filters, today);
  return queryOptions({
    queryKey: ["transactions", filters, bounds],
    queryFn: async () => {
      if (bounds.from && bounds.to && bounds.from > bounds.to) return { rows: [], count: 0 };
      let query = supabase.from("financial_entries")
        .select("id, name, amount, bucket, entry_date, is_test", { count: "exact" })
        .eq("kind", "transaction");
      if (bounds.from) query = query.gte("entry_date", bounds.from);
      if (bounds.to) query = query.lte("entry_date", bounds.to);
      const offset = (filters.page - 1) * TRANSACTIONS_PAGE_SIZE;
      const { data, error, count } = await query.order("entry_date", { ascending: false }).order("id").range(offset, offset + TRANSACTIONS_PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: data.map((row) => ({ ...row, amount: Number(row.amount) })), count: count ?? 0 };
    },
  });
}

export const budgetsQuery = queryOptions({
  queryKey: ["budgets"],
  queryFn: async () => {
    const { data, error } = await supabase.from("budgets")
      .select("id, name, monthly_income, needs, wants, savings, is_primary, is_test")
      .order("created_at").order("id").limit(1000);
    if (error) throw error;
    return data.map((budget) => ({ ...budget, monthly_income: Number(budget.monthly_income), needs: Number(budget.needs), wants: Number(budget.wants), savings: Number(budget.savings) }));
  },
});
