// =====================================================================
// MoneyMate – Feature 3: database access for the Plaid Edge Functions
//
// Uses the Supabase SERVICE ROLE key, which Supabase gives every Edge
// Function automatically. That key skips Row Level Security, which is
// why it lives only here, on the server (schema doc: "Rules for the
// Team"). Every write sets user_id explicitly to the signed-in user.
//
// Deno only. Handlers depend on the MoneyMateDb interface, so tests use
// an in-memory fake instead.
// =====================================================================
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type {
  AccountRow,
  BalanceHistoryRow,
  CategoryMapEntry,
  InstitutionRow,
  TransactionRow,
} from './plaid-transform.ts';

export class DbError extends Error {
  constructor(step: string, message: string) {
    super(`${step}: ${message}`);
    this.name = 'DbError';
  }
}

export interface SavedAccount {
  id: string;
  plaid_account_id: string;
  name: string;
  mask: string | null;
  type: string;
}

export interface AuditEntry {
  user_id: string;
  action: string;
  table_name?: string;
  record_id?: string;
  details?: Record<string, unknown>;
}

export interface PlaidItemRecord {
  id: string; // our uuid
  plaid_item_id: string;
  transactions_cursor: string | null;
  status: string;
}

export interface SyncRunResult {
  status: 'success' | 'error';
  added: number;
  modified: number;
  removed: number;
  error_message?: string | null;
}

export interface MoneyMateDb {
  getUserTimezone(userId: string): Promise<string | null>;
  upsertInstitution(row: InstitutionRow): Promise<void>;
  /** Returns our plaid_items.id (uuid). */
  upsertPlaidItem(row: { user_id: string; plaid_item_id: string; institution_id: string | null; environment: string }): Promise<string>;
  storeAccessToken(plaidItemRowId: string, accessToken: string): Promise<void>;
  upsertAccounts(rows: AccountRow[]): Promise<SavedAccount[]>;
  upsertBalanceHistory(rows: BalanceHistoryRow[]): Promise<void>;
  writeAudit(entry: AuditEntry): Promise<void>;

  // --- Sync -------------------------------------------------------------
  /** The user's bank logins that are not removed (optionally just one). */
  listPlaidItems(userId: string, onlyItemRowId?: string): Promise<PlaidItemRecord[]>;
  getAccessToken(itemRowId: string): Promise<string | null>;
  getCategoryMap(): Promise<{ entries: CategoryMapEntry[]; otherCategoryId: string }>;
  startSyncRun(userId: string, itemRowId: string): Promise<number>;
  finishSyncRun(runId: number, result: SyncRunResult): Promise<void>;
  upsertTransactions(rows: TransactionRow[]): Promise<void>;
  deleteTransactions(userId: string, plaidTransactionIds: string[]): Promise<void>;
  /** Only called after every write succeeded, so no transaction is ever skipped. */
  saveSyncSuccess(itemRowId: string, cursor: string, syncedAt: Date): Promise<void>;
  markItemProblem(itemRowId: string, status: 'login_required' | 'error', errorCode: string): Promise<void>;
}

const BATCH = 500;
function chunks<T>(rows: T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export function createServiceDb(): MoneyMateDb {
  const sb: SupabaseClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  return {
    async getUserTimezone(userId) {
      const { data, error } = await sb.from('user_settings').select('timezone').eq('user_id', userId).maybeSingle();
      if (error) throw new DbError('read user_settings', error.message);
      return data?.timezone ?? null;
    },

    async upsertInstitution(row) {
      const { error } = await sb.from('institutions').upsert(row, { onConflict: 'id' });
      if (error) throw new DbError('save institution', error.message);
    },

    async upsertPlaidItem(row) {
      const { data, error } = await sb
        .from('plaid_items')
        .upsert(
          { ...row, status: 'active', error_code: null, removed_at: null },
          { onConflict: 'plaid_item_id' },
        )
        .select('id')
        .single();
      if (error || !data) throw new DbError('save plaid_item', error?.message ?? 'no row returned');
      return data.id as string;
    },

    async storeAccessToken(plaidItemRowId, accessToken) {
      const { error } = await sb.rpc('store_plaid_access_token', {
        p_plaid_item_id: plaidItemRowId,
        p_access_token: accessToken,
      });
      if (error) throw new DbError('store access token', error.message);
    },

    async upsertAccounts(rows) {
      if (rows.length === 0) return [];
      // include_in_safe_to_spend is left out on purpose: the schema's
      // trigger sets it for new accounts, and updates keep the user's choice.
      const { data, error } = await sb
        .from('accounts')
        .upsert(rows, { onConflict: 'plaid_account_id' })
        .select('id, plaid_account_id, name, mask, type');
      if (error || !data) throw new DbError('save accounts', error?.message ?? 'no rows returned');
      return data as SavedAccount[];
    },

    async upsertBalanceHistory(rows) {
      if (rows.length === 0) return;
      const { error } = await sb.from('account_balance_history').upsert(rows, { onConflict: 'account_id,as_of_date' });
      if (error) throw new DbError('save balance history', error.message);
    },

    async writeAudit(entry) {
      const { error } = await sb.from('audit_log').insert({ ...entry, actor: 'service' });
      if (error) throw new DbError('write audit_log', error.message);
    },

    async listPlaidItems(userId, onlyItemRowId) {
      let q = sb
        .from('plaid_items')
        .select('id, plaid_item_id, transactions_cursor, status')
        .eq('user_id', userId)
        .neq('status', 'removed');
      if (onlyItemRowId) q = q.eq('id', onlyItemRowId);
      const { data, error } = await q;
      if (error) throw new DbError('read plaid_items', error.message);
      return (data ?? []) as PlaidItemRecord[];
    },

    async getAccessToken(itemRowId) {
      const { data, error } = await sb.rpc('get_plaid_access_token', { p_plaid_item_id: itemRowId });
      if (error) throw new DbError('read access token', error.message);
      return (data as string | null) ?? null;
    },

    async getCategoryMap() {
      const [map, other] = await Promise.all([
        sb.from('plaid_category_map').select('plaid_primary_category, plaid_detailed_category, category_id'),
        sb.from('categories').select('id').eq('slug', 'other').is('user_id', null).single(),
      ]);
      if (map.error) throw new DbError('read plaid_category_map', map.error.message);
      if (other.error || !other.data) throw new DbError('read "other" category', other.error?.message ?? 'missing');
      return { entries: (map.data ?? []) as CategoryMapEntry[], otherCategoryId: other.data.id as string };
    },

    async startSyncRun(userId, itemRowId) {
      const { data, error } = await sb
        .from('sync_runs')
        .insert({ user_id: userId, plaid_item_id: itemRowId, status: 'running' })
        .select('id')
        .single();
      if (error || !data) throw new DbError('start sync_run', error?.message ?? 'no row returned');
      return data.id as number;
    },

    async finishSyncRun(runId, result) {
      const { error } = await sb
        .from('sync_runs')
        .update({
          status: result.status,
          added_count: result.added,
          modified_count: result.modified,
          removed_count: result.removed,
          error_message: result.error_message ?? null,
          finished_at: new Date().toISOString(),
        })
        .eq('id', runId);
      if (error) throw new DbError('finish sync_run', error.message);
    },

    async upsertTransactions(rows) {
      for (const batch of chunks(rows)) {
        // Only the bank's columns are sent, so the user's category,
        // notes and hidden flag are never overwritten.
        const { error } = await sb.from('transactions').upsert(batch, { onConflict: 'plaid_transaction_id' });
        if (error) throw new DbError('save transactions', error.message);
      }
    },

    async deleteTransactions(userId, plaidTransactionIds) {
      for (const batch of chunks(plaidTransactionIds)) {
        const { error } = await sb
          .from('transactions')
          .delete()
          .eq('user_id', userId)
          .in('plaid_transaction_id', batch);
        if (error) throw new DbError('delete transactions', error.message);
      }
    },

    async saveSyncSuccess(itemRowId, cursor, syncedAt) {
      const { error } = await sb
        .from('plaid_items')
        .update({ transactions_cursor: cursor, last_synced_at: syncedAt.toISOString(), status: 'active', error_code: null })
        .eq('id', itemRowId);
      if (error) throw new DbError('save cursor', error.message);
    },

    async markItemProblem(itemRowId, status, errorCode) {
      const { error } = await sb.from('plaid_items').update({ status, error_code: errorCode }).eq('id', itemRowId);
      if (error) throw new DbError('mark plaid_item problem', error.message);
    },
  };
}
