// Tests for plaid-sync, with an in-memory database that behaves like the
// real tables (upsert by plaid_transaction_id) and a scripted fake Plaid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllPages, handleSync, MUTATION_DURING_PAGINATION, type SyncDeps } from './handler.ts';
import { PlaidApiError, type SyncTransactionsResponse } from '../_shared/plaid-client.ts';
import type { AuditEntry, MoneyMateDb, PlaidItemRecord, SavedAccount, SyncRunResult } from '../_shared/db.ts';
import type {
  AccountRow,
  BalanceHistoryRow,
  CategoryMapEntry,
  InstitutionRow,
  PlaidAccount,
  PlaidTransaction,
  TransactionRow,
} from '../_shared/plaid-transform.ts';

const URL = 'https://example.supabase.co/functions/v1/plaid-sync';
const post = (body: unknown = {}) =>
  new Request(URL, { method: 'POST', headers: { Authorization: 'Bearer jwt' }, body: JSON.stringify(body) });

// --- Sandbox-shaped data --------------------------------------------------

const CHECKING: PlaidAccount = {
  account_id: 'pa-checking',
  name: 'Plaid Checking',
  mask: '0000',
  type: 'depository',
  subtype: 'checking',
  balances: { current: 110, available: 100, iso_currency_code: 'USD' },
};

function txn(id: string, amount: number, extra: Partial<PlaidTransaction> = {}): PlaidTransaction {
  return {
    transaction_id: id,
    account_id: 'pa-checking',
    amount,
    iso_currency_code: 'USD',
    date: '2026-12-03',
    name: id.toUpperCase(),
    merchant_name: null,
    pending: false,
    personal_finance_category: { primary: 'FOOD_AND_DRINK', detailed: 'FOOD_AND_DRINK_FAST_FOOD' },
    ...extra,
  };
}

function page(p: Partial<SyncTransactionsResponse>): SyncTransactionsResponse {
  return {
    added: [],
    modified: [],
    removed: [],
    next_cursor: 'c1',
    has_more: false,
    accounts: [CHECKING],
    transactions_update_status: 'HISTORICAL_UPDATE_COMPLETE',
    ...p,
  };
}

// --- Fakes ---------------------------------------------------------------

class FakeDb implements MoneyMateDb {
  items: Array<PlaidItemRecord & { user_id: string; last_synced_at?: string; error_code?: string | null }> = [];
  tokens = new Map<string, string>();
  accounts = new Map<string, AccountRow & { id: string }>();
  txns = new Map<string, TransactionRow & { user_category_id?: string | null }>();
  runs: Array<{ id: number; item: string } & Partial<SyncRunResult>> = [];
  history: BalanceHistoryRow[] = [];
  failOn: string | null = null;

  private check(step: string) {
    if (this.failOn === step) throw new Error(`${step} failed`);
  }
  async getUserTimezone() { return 'America/New_York'; }
  async upsertInstitution(_r: InstitutionRow) {}
  async upsertPlaidItem() { return 'unused'; }
  async storeAccessToken() {}
  async writeAudit(_e: AuditEntry) {}
  async upsertAccounts(rows: AccountRow[]): Promise<SavedAccount[]> {
    this.check('accounts');
    return rows.map((r) => {
      const id = this.accounts.get(r.plaid_account_id)?.id ?? `acc-${this.accounts.size + 1}`;
      this.accounts.set(r.plaid_account_id, { ...r, id });
      return { id, plaid_account_id: r.plaid_account_id, name: r.name, mask: r.mask, type: r.type };
    });
  }
  async upsertBalanceHistory(rows: BalanceHistoryRow[]) { this.history.push(...rows); }
  async listPlaidItems(userId: string, only?: string) {
    return this.items.filter((i) => i.user_id === userId && i.status !== 'removed' && (!only || i.id === only));
  }
  async getAccessToken(itemRowId: string) { return this.tokens.get(itemRowId) ?? null; }
  async getCategoryMap(): Promise<{ entries: CategoryMapEntry[]; otherCategoryId: string }> {
    this.check('categories');
    return {
      entries: [
        { plaid_primary_category: 'FOOD_AND_DRINK', plaid_detailed_category: null, category_id: 'eating_out' },
        { plaid_primary_category: 'INCOME', plaid_detailed_category: null, category_id: 'income' },
      ],
      otherCategoryId: 'other',
    };
  }
  async startSyncRun(_u: string, item: string) {
    const id = this.runs.length + 1;
    this.runs.push({ id, item, status: undefined });
    return id;
  }
  async finishSyncRun(runId: number, result: SyncRunResult) {
    Object.assign(this.runs[runId - 1], result);
  }
  async upsertTransactions(rows: TransactionRow[]) {
    this.check('transactions');
    for (const r of rows) {
      const existing = this.txns.get(r.plaid_transaction_id);
      // Like a real upsert: only the columns sent are changed.
      this.txns.set(r.plaid_transaction_id, { ...existing, ...r });
    }
  }
  async deleteTransactions(userId: string, ids: string[]) {
    for (const id of ids) if (this.txns.get(id)?.user_id === userId) this.txns.delete(id);
  }
  async saveSyncSuccess(itemRowId: string, cursor: string, at: Date) {
    const item = this.items.find((i) => i.id === itemRowId)!;
    item.transactions_cursor = cursor;
    item.last_synced_at = at.toISOString();
    item.status = 'active';
    item.error_code = null;
  }
  async markItemProblem(itemRowId: string, status: 'login_required' | 'error', code: string) {
    const item = this.items.find((i) => i.id === itemRowId)!;
    item.status = status;
    item.error_code = code;
  }
}

/** Fake Plaid: each call takes the next scripted reply for that cursor. */
function scriptedPlaid(script: Record<string, Array<SyncTransactionsResponse | Error>>) {
  const calls: Array<string | null> = [];
  const plaid: SyncDeps['plaid'] = {
    syncTransactions: async (_token, cursor) => {
      calls.push(cursor);
      const queue = script[cursor ?? 'START'];
      if (!queue || queue.length === 0) return page({ next_cursor: cursor ?? 'c0' });
      const next = queue.length > 1 ? queue.shift()! : queue[0];
      if (next instanceof Error) throw next;
      return next;
    },
    getAccounts: async () => ({ accounts: [CHECKING], institutionId: 'ins_1' }),
  };
  return { plaid, calls };
}

function setup(script: Record<string, Array<SyncTransactionsResponse | Error>>) {
  const db = new FakeDb();
  db.items.push({ id: 'item-1', user_id: 'user-1', plaid_item_id: 'plaid-item', transactions_cursor: null, status: 'active' });
  db.tokens.set('item-1', 'access-sandbox-1');
  const { plaid, calls } = scriptedPlaid(script);
  const sleeps: number[] = [];
  const deps: SyncDeps = {
    getUserId: async () => 'user-1',
    plaid,
    db,
    now: () => new Date('2026-12-04T15:00:00Z'),
    sleep: async (ms) => { sleeps.push(ms); },
    log: () => {},
  };
  return { db, deps, calls, sleeps };
}

const run = async (deps: SyncDeps, body: unknown = {}) => {
  const res = await handleSync(post(body), deps);
  return { status: res.status, body: await res.json() };
};

// --- First sync ------------------------------------------------------------

test('first sync saves accounts and transactions with our sign and categories', async () => {
  const { db, deps } = setup({
    START: [page({ added: [txn('coffee', 4.75), txn('payroll', -650, { personal_finance_category: { primary: 'INCOME', detailed: 'INCOME_WAGES' } })] })],
  });
  const { status, body } = await run(deps);
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.items[0].status, 'synced');
  assert.equal(body.items[0].added, 2);

  assert.equal(db.txns.get('coffee')?.amount, -4.75);
  assert.equal(db.txns.get('coffee')?.category_id, 'eating_out');
  assert.equal(db.txns.get('payroll')?.amount, 650);
  assert.equal(db.txns.get('payroll')?.category_id, 'income');
  assert.equal(db.txns.get('coffee')?.account_id, 'acc-1');
  assert.equal(db.accounts.get('pa-checking')?.type, 'checking');
});

test('loan account: balance saved, its transactions not imported', async () => {
  const LOAN: PlaidAccount = {
    account_id: 'pa-loan',
    name: 'Plaid Student Loan',
    mask: '3333',
    type: 'loan',
    subtype: 'student',
    balances: { current: 65262, available: null, iso_currency_code: 'USD' },
  };
  const CARD: PlaidAccount = {
    account_id: 'pa-card',
    name: 'Plaid Credit Card',
    mask: '3333',
    type: 'credit',
    subtype: 'credit card',
    balances: { current: 410, available: 2000, limit: 2000, iso_currency_code: 'USD' },
  };
  const { db, deps } = setup({
    START: [page({
      accounts: [CHECKING, LOAN, CARD],
      added: [txn('coffee', 4.75), txn('disbursement', -25000, { account_id: 'pa-loan' }), txn('books', 80, { account_id: 'pa-card' })],
    })],
  });
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'synced');
  assert.equal(body.items[0].added, 2);
  assert.ok(db.txns.has('coffee'));
  assert.ok(db.txns.has('books'));
  assert.equal(db.txns.has('disbursement'), false);
  assert.equal(db.accounts.get('pa-loan')?.type, 'loan');
  assert.equal(db.accounts.get('pa-loan')?.current_balance, 65262);
  assert.equal(db.history.length, 3, 'balance snapshot for every account, loan included');
  assert.equal(db.items[0].transactions_cursor, 'c1');
});

test('first sync with only loan transactions is "synced", not "still fetching"', async () => {
  const LOAN: PlaidAccount = { ...CHECKING, account_id: 'pa-loan', type: 'loan', subtype: 'student' };
  const { db, deps } = setup({
    START: [page({ accounts: [LOAN], added: [txn('disbursement', -25000, { account_id: 'pa-loan' })] })],
  });
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'synced');
  assert.equal(body.items[0].added, 0);
  assert.equal(db.txns.size, 0);
});

test('cursor and last-synced time are saved after a good sync', async () => {
  const { db, deps } = setup({ START: [page({ added: [txn('a', 1)], next_cursor: 'c1' })] });
  await run(deps);
  assert.equal(db.items[0].transactions_cursor, 'c1');
  assert.equal(db.items[0].last_synced_at, '2026-12-04T15:00:00.000Z');
  assert.equal(db.runs[0].status, 'success');
  assert.equal(db.runs[0].added, 1);
  assert.equal(db.history.length, 1);
});

test('multiple pages are all saved', async () => {
  const { db, deps } = setup({
    START: [page({ added: [txn('a', 1)], next_cursor: 'p2', has_more: true })],
    p2: [page({ added: [txn('b', 2)], next_cursor: 'c1' })],
  });
  await run(deps);
  assert.deepEqual([...db.txns.keys()].sort(), ['a', 'b']);
  assert.equal(db.items[0].transactions_cursor, 'c1');
});

// --- Second sync -----------------------------------------------------------

test('"Sync now" twice: no duplicates, second sync starts from the cursor', async () => {
  const { db, deps, calls } = setup({ START: [page({ added: [txn('a', 1), txn('b', 2)], next_cursor: 'c1' })] });
  await run(deps);
  await run(deps);
  assert.equal(db.txns.size, 2);
  assert.deepEqual(calls, [null, 'c1']);
});

test('new transactions on a later sync are added', async () => {
  const { db, deps } = setup({
    START: [page({ added: [txn('a', 1)], next_cursor: 'c1' })],
    c1: [page({ added: [txn('b', 2)], next_cursor: 'c2' })],
  });
  await run(deps);
  const { body } = await run(deps);
  assert.equal(body.items[0].added, 1);
  assert.equal(db.txns.size, 2);
  assert.equal(db.items[0].transactions_cursor, 'c2');
});

test('pending coffee posts: pending row removed, posted row added, shown once', async () => {
  const { db, deps } = setup({
    START: [page({ added: [txn('pending-1', 4.75, { pending: true })], next_cursor: 'c1' })],
    c1: [page({
      added: [txn('posted-1', 5.25, { pending_transaction_id: 'pending-1' })],
      removed: [{ transaction_id: 'pending-1' }],
      next_cursor: 'c2',
    })],
  });
  await run(deps);
  assert.equal(db.txns.get('pending-1')?.is_pending, true);
  await run(deps);
  assert.deepEqual([...db.txns.keys()], ['posted-1']);
  assert.equal(db.txns.get('posted-1')?.amount, -5.25);
  assert.equal(db.txns.get('posted-1')?.pending_transaction_id, 'pending-1');
});

test("a modified transaction keeps the user's own category choice", async () => {
  const { db, deps } = setup({
    START: [page({ added: [txn('a', 12)], next_cursor: 'c1' })],
    c1: [page({ modified: [txn('a', 15)], next_cursor: 'c2' })],
  });
  await run(deps);
  db.txns.get('a')!.user_category_id = 'fun'; // user re-categorised it
  await run(deps);
  assert.equal(db.txns.get('a')?.amount, -15);
  assert.equal(db.txns.get('a')?.user_category_id, 'fun');
});

// --- Plaid still preparing data ---------------------------------------------

test('right after connecting, waits and retries while Plaid is NOT_READY', async () => {
  const { db, deps, sleeps } = setup({
    START: [
      page({ transactions_update_status: 'NOT_READY', next_cursor: '' }),
      page({ added: [txn('a', 1)], next_cursor: 'c1' }),
    ],
  });
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'synced');
  assert.deepEqual(sleeps, [3000]);
  assert.equal(db.txns.size, 1);
});

test('still NOT_READY after retries: "still fetching", cursor not saved', async () => {
  const { db, deps, sleeps } = setup({ START: [page({ transactions_update_status: 'NOT_READY', next_cursor: '' })] });
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'still_fetching');
  assert.equal(body.ok, true);
  assert.equal(sleeps.length, 3);
  assert.equal(db.items[0].transactions_cursor, null);
});

test('first sync says complete but is empty: cursor saved, user told to check back', async () => {
  const { db, deps } = setup({
    START: [page({ transactions_update_status: 'INITIAL_UPDATE_COMPLETE', next_cursor: 'c1' })],
    c1: [page({ added: [txn('a', 1)], next_cursor: 'c2' })],
  });
  const first = await run(deps);
  assert.equal(first.body.items[0].status, 'still_fetching');
  assert.equal(db.items[0].transactions_cursor, 'c1', 'cursor saved, nothing lost');

  const second = await run(deps);
  assert.equal(second.body.items[0].status, 'synced');
  assert.equal(db.txns.size, 1);
});

test('later empty syncs are just "up to date"', async () => {
  const { deps } = setup({ START: [page({ added: [txn('a', 1)], next_cursor: 'c1' })] });
  await run(deps);
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'synced');
});

test('data changed mid-sync: restarts from the original cursor', async () => {
  const { db, deps, calls } = setup({
    START: [
      page({ added: [txn('a', 1)], next_cursor: 'p2', has_more: true }),
      page({ added: [txn('a', 1)], next_cursor: 'p2b', has_more: true }),
    ],
    p2: [new PlaidApiError(400, 'TRANSACTIONS_ERROR', MUTATION_DURING_PAGINATION, null, 'changed')],
    p2b: [page({ added: [txn('b', 2)], next_cursor: 'c1' })],
  });
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'synced');
  assert.deepEqual(calls, [null, 'p2', null, 'p2b']);
  assert.equal(db.txns.size, 2);
});

test('fetchAllPages gives up after too many restarts', async () => {
  const err = new PlaidApiError(400, 'TRANSACTIONS_ERROR', MUTATION_DURING_PAGINATION, null, 'changed');
  await assert.rejects(fetchAllPages(async () => { throw err; }, 't', null, { maxRestarts: 2 }), PlaidApiError);
});

// --- Problems ----------------------------------------------------------------

test('bank needs a new login: item marked login_required, friendly message', async () => {
  const { db, deps } = setup({ START: [new PlaidApiError(400, 'ITEM_ERROR', 'ITEM_LOGIN_REQUIRED', 'req-1', 'login')] });
  const { body } = await run(deps);
  assert.equal(body.ok, false);
  assert.equal(body.items[0].status, 'login_required');
  assert.match(body.items[0].message, /log in again/);
  assert.equal(db.items[0].status, 'login_required');
  assert.equal(db.runs[0].status, 'error');
  assert.equal(db.runs[0].error_message, 'ITEM_LOGIN_REQUIRED');
});

test('saving transactions fails: cursor NOT moved, so nothing is skipped next time', async () => {
  const { db, deps } = setup({ START: [page({ added: [txn('a', 1)], next_cursor: 'c1' })] });
  db.failOn = 'transactions';
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'error');
  assert.equal(db.items[0].transactions_cursor, null);
  assert.equal(db.items[0].status, 'active', 'a database hiccup is not the bank’s fault');
  assert.equal(db.runs[0].status, 'error');
});

test('missing access token: asks the user to reconnect', async () => {
  const { db, deps } = setup({});
  db.tokens.clear();
  const { body } = await run(deps);
  assert.equal(body.items[0].status, 'error');
  assert.match(body.items[0].message, /reconnect/);
  assert.equal(db.items[0].error_code, 'ACCESS_TOKEN_MISSING');
});

test('error messages never include tokens or raw Plaid codes', async () => {
  const { deps } = setup({ START: [new PlaidApiError(500, 'API_ERROR', 'INTERNAL_SERVER_ERROR', 'req-9', 'boom')] });
  const res = await handleSync(post(), deps);
  const text = await res.text();
  assert.doesNotMatch(text, /access-sandbox|INTERNAL_SERVER_ERROR|req-9/);
});

// --- Requests ----------------------------------------------------------------

test('no bank connected yet: friendly empty answer', async () => {
  const { db, deps } = setup({});
  db.items = [];
  const { status, body } = await run(deps);
  assert.equal(status, 200);
  assert.deepEqual(body.items, []);
});

test("another user's bank id: 404, nothing synced", async () => {
  const { db, deps, calls } = setup({});
  db.items[0].user_id = 'someone-else';
  const { status } = await run(deps, { plaid_item_id: 'item-1' });
  assert.equal(status, 404);
  assert.equal(calls.length, 0);
});

test('not signed in: 401', async () => {
  const { deps } = setup({});
  deps.getUserId = async () => null;
  assert.equal((await run(deps)).status, 401);
});

test('bad plaid_item_id type: 400', async () => {
  const { deps } = setup({});
  assert.equal((await run(deps, { plaid_item_id: 7 })).status, 400);
});

test('category list unavailable: 500 with a friendly message', async () => {
  const { db, deps } = setup({});
  db.failOn = 'categories';
  const { status, body } = await run(deps);
  assert.equal(status, 500);
  assert.match(body.error, /try again/);
});
