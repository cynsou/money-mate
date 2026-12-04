// MoneyMate – Feature 3: calls from the web app to the Plaid Edge Functions.
//
// Uses the app's normal Supabase client (anon key + the user's sign-in).
// supabase.functions.invoke adds the user's sign-in automatically, which
// is how the functions know who is asking. No Plaid keys or tokens are
// ever handled here.
import type { SupabaseClient } from '@supabase/supabase-js';
import { friendlyErrorText, type ItemSyncResult } from './plaid-ui-helpers';

export class PlaidRequestError extends Error {}

export interface LinkTokenResponse {
  link_token: string;
  expiration: string;
  environment: 'sandbox' | 'production';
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
  message?: string;
}

/** One connected bank, as the user may see it (RLS: own rows only). */
export interface BankConnection {
  id: string;
  status: 'active' | 'login_required' | 'error' | 'removed';
  environment: string;
  last_synced_at: string | null;
  institution_name: string | null;
}

async function call<T>(supabase: SupabaseClient, fn: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    // Our functions reply { error: "friendly text" }; read it if we can.
    // deno-lint-ignore no-explicit-any
    const response: Response | undefined = (error as any)?.context;
    let replyBody: unknown = null;
    try {
      replyBody = response ? await response.json() : null;
    } catch {
      // not JSON: keep the fallback message
    }
    throw new PlaidRequestError(friendlyErrorText(replyBody, "We couldn't reach MoneyMate. Check your connection and try again."));
  }
  return data as T;
}

export const createLinkToken = (supabase: SupabaseClient) =>
  call<LinkTokenResponse>(supabase, 'plaid-create-link-token');

export const exchangePublicToken = (supabase: SupabaseClient, publicToken: string, institutionName?: string) =>
  call<ExchangeResponse>(supabase, 'plaid-exchange-token', {
    public_token: publicToken,
    institution_name: institutionName,
  });

export const syncTransactions = (supabase: SupabaseClient, plaidItemId?: string) =>
  call<SyncResponse>(supabase, 'plaid-sync', plaidItemId ? { plaid_item_id: plaidItemId } : {});

/** The signed-in user's connected banks, straight from the database. */
export async function loadBankConnections(supabase: SupabaseClient): Promise<BankConnection[]> {
  const { data, error } = await supabase
    .from('plaid_items')
    .select('id, status, environment, last_synced_at, institutions(name)')
    .neq('status', 'removed')
    .order('created_at', { ascending: true });
  if (error) throw new PlaidRequestError("We couldn't load your connected banks.");
  // deno-lint-ignore no-explicit-any
  return (data ?? []).map((row: any) => ({
    id: row.id,
    status: row.status,
    environment: row.environment,
    last_synced_at: row.last_synced_at,
    institution_name: row.institutions?.name ?? null,
  }));
}
