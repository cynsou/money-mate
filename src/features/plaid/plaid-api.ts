// MoneyMate – Feature 3: calls from the web app to the Plaid Edge Functions.
//
// Uses the app's normal Supabase client (anon key + the user's sign-in).
// supabase.functions.invoke adds the user's sign-in automatically, which
// is how the functions know who is asking. No Plaid keys or tokens are
// ever handled here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { friendlyErrorText, type ItemSyncResult } from "./plaid-ui-helpers";

// Accept any typed or untyped SupabaseClient instance across app schemas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnySupabaseClient = SupabaseClient<any, any, any>;

export class PlaidRequestError extends Error {}

export interface LinkTokenResponse {
  link_token: string;
  expiration: string;
  environment: "sandbox" | "production";
}

export interface ConnectedAccount {
  id: string;
  name: string;
  mask: string | null;
  type: string;
}

export interface ExchangeResponse {
  ok: true;
  plaid_item_id: string;
  institution_name: string;
  environment: string;
  accounts: ConnectedAccount[];
}

export interface SyncResponse {
  ok: boolean;
  items: ItemSyncResult[];
  message?: string | undefined;
}

/** One connected bank, as the user may see it (RLS: own rows only). */
export interface BankConnection {
  id: string;
  status: "active" | "login_required" | "error" | "removed";
  environment: string;
  last_synced_at: string | null;
  institution_name: string | null;
}

async function call<T>(
  supabase: AnySupabaseClient,
  fn: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const response: Response | undefined = (error as any)?.context;
    let replyBody: unknown = null;
    try {
      replyBody = response ? await response.json() : null;
    } catch {
      // not JSON: keep the fallback message
    }
    throw new PlaidRequestError(
      friendlyErrorText(
        replyBody,
        "Plaid Sandbox Edge Functions aren't reachable on this environment yet. You can import sample bank activity or add balances manually below.",
      ),
    );
  }
  return data as T;
}

export const createLinkToken = (supabase: AnySupabaseClient) =>
  call<LinkTokenResponse>(supabase, "plaid-create-link-token");

export const exchangePublicToken = (
  supabase: AnySupabaseClient,
  publicToken: string,
  institutionName?: string | undefined,
) =>
  call<ExchangeResponse>(supabase, "plaid-exchange-token", {
    public_token: publicToken,
    ...(institutionName !== undefined ? { institution_name: institutionName } : {}),
  });

export const syncTransactions = (supabase: AnySupabaseClient, plaidItemId?: string | undefined) =>
  call<SyncResponse>(
    supabase,
    "plaid-sync",
    plaidItemId !== undefined ? { plaid_item_id: plaidItemId } : {},
  );

/**
 * Loads connected Plaid items when `plaid_items` exists on the database.
 * If the project is still using the lightweight `bank_accounts` table without `mm_schema_v1`,
 * returns an empty list cleanly instead of flashing an unrecoverable database error on mount.
 */
export async function loadBankConnections(supabase: AnySupabaseClient): Promise<BankConnection[]> {
  const { data, error } = await supabase
    .from("plaid_items")
    .select("id, status, environment, last_synced_at, institutions(name)")
    .neq("status", "removed")
    .order("created_at", { ascending: true });

  if (error) {
    const code = "code" in error ? String(error.code ?? "") : "";
    const msg = String(error.message ?? "");
    if (
      code === "42P01" ||
      code === "PGRST205" ||
      /plaid_items|schema cache|does not exist/i.test(msg)
    ) {
      return [];
    }
    throw new PlaidRequestError("Couldn't load your connected banks right now.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((row: any) => ({
    id: String(row.id),
    status: row.status,
    environment: String(row.environment ?? "sandbox"),
    last_synced_at: row.last_synced_at ?? null,
    institution_name: row.institutions?.name ?? null,
  }));
}
