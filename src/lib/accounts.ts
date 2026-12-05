import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const bankAccountsQuery = queryOptions({
  queryKey: ["bank_accounts"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("bank_accounts")
      .select("id, bank_name, nickname, account_type, last4, balance")
      .order("created_at");
    if (error) throw error;
    return data.map((a) => ({ ...a, balance: Number(a.balance) }));
  },
});

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name")
      .eq("id", u.user.id)
      .maybeSingle();
    if (error) throw error;
    return { id: u.user.id, email: u.user.email ?? "", displayName: data?.display_name ?? "" };
  },
});
