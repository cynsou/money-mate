// Tests for the plaid-exchange-token handler, with an in-memory database
// and a fake Plaid. Sandbox-shaped data throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleExchangeToken, type ExchangeTokenDeps } from './handler.ts';
import { PlaidApiError } from '../_shared/plaid-client.ts';
import type { AuditEntry, MoneyMateDb, SavedAccount } from '../_shared/db.ts';
import type { AccountRow, BalanceHistoryRow, InstitutionRow, PlaidAccount } from '../_shared/plaid-transform.ts';

const URL = 'https://example.supabase.co/functions/v1/plaid-exchange-token';
const ACCESS_TOKEN = 'access-sandbox-SECRET-123';

function post(body: unknown) {
  return new Request(URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer user-jwt', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const ACCOUNTS: PlaidAccount[] = [
  {
    account_id: 'pa-checking',
    name: 'Plaid Checking',
    mask: '0000',
    type: 'depository',
    subtype: 'checking',
    balances: { current: 110, available: 100, iso_currency_code: 'USD' },
  },
  {
    account_id: 'pa-savings',
    name: 'Plaid Saving',
    mask: '1111',
    type: 'depository',
    subtype: 'savings',
    balances: { current: 210, available: 200, iso_currency_code: 'USD' },
  },
];

class FakeDb implements MoneyMateDb {
  institutions: InstitutionRow[] = [];
  items: Array<{ id: string; user_id: string; plaid_item_id: string; institution_id: string | null; environment: string }> = [];
  tokens = new Map<string, string>();
  accounts: Array<AccountRow & { id: string }> = [];
  history: BalanceHistoryRow[] = [];
  audit: AuditEntry[] = [];
  failOn: string | null = null;
  timezone: string | null = 'America/New_York';

  private check(step: string) {
    if (this.failOn === step) throw new Error(`${step} failed`);
  }
  async getUserTimezone() {
    this.check('timezone');
    return this.timezone;
  }
  async upsertInstitution(row: InstitutionRow) {
    this.check('institution');
    this.institutions.push(row);
  }
  async upsertPlaidItem(row: { user_id: string; plaid_item_id: string; institution_id: string | null; environment: string }) {
    this.check('item');
    const id = `item-row-${this.items.length + 1}`;
    this.items.push({ id, ...row });
    return id;
  }
  async storeAccessToken(itemRowId: string, token: string) {
    this.check('token');
    this.tokens.set(itemRowId, token);
  }
  async upsertAccounts(rows: AccountRow[]): Promise<SavedAccount[]> {
    this.check('accounts');
    return rows.map((r, i) => {
      const saved = { ...r, id: `acc-row-${i + 1}` };
      this.accounts.push(saved);
      return { id: saved.id, plaid_account_id: r.plaid_account_id, name: r.name, mask: r.mask, type: r.type };
    });
  }
  async upsertBalanceHistory(rows: BalanceHistoryRow[]) {
    this.check('history');
    this.history.push(...rows);
  }
  async writeAudit(entry: AuditEntry) {
    this.check('audit');
    this.audit.push(entry);
  }
}

function setup(overrides: Partial<ExchangeTokenDeps['plaid']> = {}) {
  const db = new FakeDb();
  const removed: string[] = [];
  const logs: string[] = [];
  const plaid: ExchangeTokenDeps['plaid'] = {
    env: 'sandbox',
    exchangePublicToken: async () => ({ access_token: ACCESS_TOKEN, item_id: 'plaid-item-abc' }),
    getAccounts: async () => ({ accounts: ACCOUNTS, institutionId: 'ins_109508' }),
    getInstitution: async () => ({ institution_id: 'ins_109508', name: 'First Platypus Bank', primary_color: '#1f1f1f' }),
    removeItem: async (token: string) => {
      removed.push(token);
    },
    ...overrides,
  };
  const deps: ExchangeTokenDeps = {
    getUserId: async () => 'user-1',
    plaid,
    db,
    // 02:00 UTC on Dec 5 is still Dec 4 in New York.
    now: () => new Date('2026-12-05T02:00:00Z'),
    log: (m) => logs.push(m),
  };
  return { db, deps, removed, logs };
}

const GOOD_BODY = { public_token: 'public-sandbox-xyz', institution_name: 'First Platypus Bank' };

// --- Happy path ---------------------------------------------------------

test('connects a bank: saves bank, login, token, accounts and balances', async () => {
  const { db, deps, removed } = setup();
  const res = await handleExchangeToken(post(GOOD_BODY), deps);
  assert.equal(res.status, 200);

  assert.equal(db.institutions[0].name, 'First Platypus Bank');
  assert.deepEqual(db.items[0], {
    id: 'item-row-1',
    user_id: 'user-1',
    plaid_item_id: 'plaid-item-abc',
    institution_id: 'ins_109508',
    environment: 'sandbox',
  });
  assert.equal(db.tokens.get('item-row-1'), ACCESS_TOKEN);
  assert.equal(db.accounts.length, 2);
  assert.equal(db.accounts[0].type, 'checking');
  assert.equal(db.accounts[1].type, 'savings');
  assert.equal(db.accounts[0].plaid_item_id, 'item-row-1');
  assert.equal(db.history.length, 2);
  assert.equal(db.history[0].as_of_date, '2026-12-04', "uses the user's local date");
  assert.equal(db.audit[0].action, 'bank_linked');
  assert.equal(removed.length, 0);
});

test('response has bank name and accounts (name, last 4, type) only', async () => {
  const { deps } = setup();
  const body = await (await handleExchangeToken(post(GOOD_BODY), deps)).json();
  assert.deepEqual(body, {
    ok: true,
    plaid_item_id: 'item-row-1',
    institution_name: 'First Platypus Bank',
    environment: 'sandbox',
    accounts: [
      { id: 'acc-row-1', name: 'Plaid Checking', mask: '0000', type: 'checking' },
      { id: 'acc-row-2', name: 'Plaid Saving', mask: '1111', type: 'savings' },
    ],
  });
});

test('the access token never appears in the response', async () => {
  const { deps } = setup();
  const text = await (await handleExchangeToken(post(GOOD_BODY), deps)).text();
  assert.ok(!text.includes(ACCESS_TOKEN));
  assert.ok(!text.includes('access-'));
});

// --- Bad requests ---------------------------------------------------------

test('not signed in: 401 and Plaid is never called', async () => {
  let called = false;
  const { deps } = setup({ exchangePublicToken: async () => { called = true; return { access_token: 'x', item_id: 'y' }; } });
  deps.getUserId = async () => null;
  const res = await handleExchangeToken(post(GOOD_BODY), deps);
  assert.equal(res.status, 401);
  assert.equal(called, false);
});

test('missing or malformed public_token: 400', async () => {
  const { deps } = setup();
  for (const body of [{}, { public_token: '' }, { public_token: 'access-sandbox-1' }, { public_token: 42 }]) {
    const res = await handleExchangeToken(post(body), deps);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const notJson = new Request(URL, { method: 'POST', headers: { Authorization: 'Bearer x' }, body: 'not json' });
  assert.equal((await handleExchangeToken(notJson, deps)).status, 400);
});

test('OPTIONS preflight and GET', async () => {
  const { deps } = setup();
  assert.equal((await handleExchangeToken(new Request(URL, { method: 'OPTIONS' }), deps)).status, 200);
  assert.equal((await handleExchangeToken(new Request(URL, { method: 'GET' }), deps)).status, 405);
});

// --- Failures -------------------------------------------------------------

test('exchange fails: 502, nothing saved, friendly message', async () => {
  const { db, deps } = setup({
    exchangePublicToken: async () => {
      throw new PlaidApiError(400, 'INVALID_INPUT', 'INVALID_PUBLIC_TOKEN', 'req-1', 'bad token');
    },
  });
  const res = await handleExchangeToken(post(GOOD_BODY), deps);
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /INVALID_PUBLIC_TOKEN|req-1/);
  assert.equal(db.items.length, 0);
});

test('bank details unavailable: still connects, bank left blank', async () => {
  const { db, deps } = setup({
    getInstitution: async () => {
      throw new PlaidApiError(500, 'API_ERROR', 'INTERNAL_SERVER_ERROR', null, 'boom');
    },
  });
  const res = await handleExchangeToken(post(GOOD_BODY), deps);
  assert.equal(res.status, 200);
  assert.equal(db.items[0].institution_id, null, 'no link to a bank row that was never saved');
  assert.equal((await res.json()).institution_name, 'First Platypus Bank', 'falls back to the name from the popup');
});

for (const step of ['item', 'token', 'accounts']) {
  test(`saving fails at "${step}": 500 and the Plaid connection is removed`, async () => {
    const { db, deps, removed } = setup();
    db.failOn = step;
    const res = await handleExchangeToken(post(GOOD_BODY), deps);
    assert.equal(res.status, 500);
    assert.deepEqual(removed, [ACCESS_TOKEN], 'no orphan connection left at Plaid');
    assert.doesNotMatch(await res.text(), /failed/);
  });
}

test('getAccounts fails at Plaid: 502 and the connection is removed', async () => {
  const { deps, removed } = setup({
    getAccounts: async () => {
      throw new PlaidApiError(400, 'ITEM_ERROR', 'ITEM_LOGIN_REQUIRED', null, 'login required');
    },
  });
  const res = await handleExchangeToken(post(GOOD_BODY), deps);
  assert.equal(res.status, 502);
  assert.deepEqual(removed, [ACCESS_TOKEN]);
});

for (const step of ['history', 'audit', 'timezone']) {
  test(`"${step}" failing does not undo a good connection`, async () => {
    const { db, deps, removed } = setup();
    db.failOn = step;
    const res = await handleExchangeToken(post(GOOD_BODY), deps);
    assert.equal(res.status, 200);
    assert.equal(removed.length, 0);
    assert.equal(db.accounts.length, 2);
  });
}
