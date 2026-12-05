import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { askCoach } from "./coach.server";
import { accountFor } from "./money";

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) });

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

async function loadAccount(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const [{ data: accts }, { data: prof }] = await Promise.all([
    context.supabase.from("bank_accounts").select("balance"),
    context.supabase.from("profiles").select("display_name").eq("id", context.userId).maybeSingle(),
  ]);
  const balances = (accts ?? []).map((a) => Number(a.balance));
  return accountFor(balances, prof?.display_name ?? "").account;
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
