// Tests for plaid-client.ts, using a fake fetch (no real Plaid calls).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPlaidClient,
  PlaidApiError,
  PlaidConfigError,
  plaidConfigFromEnv,
  type PlaidConfig,
} from './plaid-client.ts';

const CONFIG: PlaidConfig = { clientId: 'test-client-id', secret: 'test-secret', env: 'sandbox' };

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
}

// --- Config -----------------------------------------------------------

test('config: reads the three secrets and defaults to sandbox', () => {
  const env: Record<string, string> = { PLAID_CLIENT_ID: ' id ', PLAID_SECRET: 'sec' };
  assert.deepEqual(plaidConfigFromEnv((n) => env[n]), { clientId: 'id', secret: 'sec', env: 'sandbox' });
});

test('config: PLAID_ENV is case-insensitive', () => {
  const env: Record<string, string> = { PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'sec', PLAID_ENV: 'Sandbox' };
  assert.equal(plaidConfigFromEnv((n) => env[n]).env, 'sandbox');
});

test('config: missing keys give a clear setup error', () => {
  assert.throws(() => plaidConfigFromEnv(() => undefined), PlaidConfigError);
  assert.throws(() => plaidConfigFromEnv((n) => (n === 'PLAID_CLIENT_ID' ? 'id' : undefined)), PlaidConfigError);
});

test('config: unknown environment is rejected', () => {
  const env: Record<string, string> = { PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'sec', PLAID_ENV: 'development' };
  assert.throws(() => plaidConfigFromEnv((n) => env[n]), /sandbox" or "production/);
});

// --- createLinkToken --------------------------------------------------

test('link token: calls the sandbox URL with the right request', async () => {
  const calls: Call[] = [];
  const plaid = createPlaidClient(CONFIG, fakeFetch(200, { link_token: 'link-sandbox-abc', expiration: '2026-12-04T16:00:00Z' }, calls));

  const result = await plaid.createLinkToken({ clientUserId: 'user-uuid-1' });

  assert.deepEqual(result, { link_token: 'link-sandbox-abc', expiration: '2026-12-04T16:00:00Z', environment: 'sandbox' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://sandbox.plaid.com/link/token/create');

  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.client_name, 'MoneyMate');
  assert.deepEqual(body.user, { client_user_id: 'user-uuid-1' });
  assert.deepEqual(body.products, ['transactions']);
  assert.deepEqual(body.country_codes, ['US']);
});

test('link token: keys go in headers, never in the request body', async () => {
  const calls: Call[] = [];
  const plaid = createPlaidClient(CONFIG, fakeFetch(200, { link_token: 'x', expiration: 'y' }, calls));
  await plaid.createLinkToken({ clientUserId: 'u' });

  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers['PLAID-CLIENT-ID'], 'test-client-id');
  assert.equal(headers['PLAID-SECRET'], 'test-secret');
  assert.ok(!String(calls[0].init.body).includes('test-secret'));
  assert.ok(!String(calls[0].init.body).includes('test-client-id'));
});

test('link token: Plaid error becomes a PlaidApiError with code and request id', async () => {
  const plaid = createPlaidClient(
    CONFIG,
    fakeFetch(400, {
      error_type: 'INVALID_INPUT',
      error_code: 'INVALID_API_KEYS',
      error_message: 'invalid client_id or secret provided',
      request_id: 'req-123',
    }),
  );
  await assert.rejects(plaid.createLinkToken({ clientUserId: 'u' }), (e: unknown) => {
    assert.ok(e instanceof PlaidApiError);
    assert.equal(e.status, 400);
    assert.equal(e.errorCode, 'INVALID_API_KEYS');
    assert.equal(e.requestId, 'req-123');
    return true;
  });
});

test('link token: network failure becomes a PlaidApiError with status 0', async () => {
  const failing = (async () => {
    throw new TypeError('fetch failed');
  }) as unknown as typeof fetch;
  const plaid = createPlaidClient(CONFIG, failing);
  await assert.rejects(plaid.createLinkToken({ clientUserId: 'u' }), (e: unknown) => {
    assert.ok(e instanceof PlaidApiError);
    assert.equal(e.status, 0);
    assert.equal(e.errorCode, 'NETWORK_ERROR');
    return true;
  });
});

test('production config uses the production URL', async () => {
  const calls: Call[] = [];
  const plaid = createPlaidClient({ ...CONFIG, env: 'production' }, fakeFetch(200, { link_token: 'x', expiration: 'y' }, calls));
  await plaid.createLinkToken({ clientUserId: 'u' });
  assert.equal(calls[0].url, 'https://production.plaid.com/link/token/create');
});

// --- Exchange, accounts, institution, remove --------------------------

test('exchange: sends the public token and returns access token + item id', async () => {
  const calls: Call[] = [];
  const plaid = createPlaidClient(CONFIG, fakeFetch(200, { access_token: 'access-sandbox-1', item_id: 'item-1', request_id: 'r' }, calls));
  assert.deepEqual(await plaid.exchangePublicToken('public-sandbox-1'), { access_token: 'access-sandbox-1', item_id: 'item-1' });
  assert.equal(calls[0].url, 'https://sandbox.plaid.com/item/public_token/exchange');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { public_token: 'public-sandbox-1' });
});

test('accounts: returns accounts and the bank id', async () => {
  const plaid = createPlaidClient(
    CONFIG,
    fakeFetch(200, { accounts: [{ account_id: 'a1' }], item: { item_id: 'i', institution_id: 'ins_109508' } }),
  );
  const result = await plaid.getAccounts('access-sandbox-1');
  assert.equal(result.institutionId, 'ins_109508');
  assert.equal(result.accounts.length, 1);
});

test('institution: asks for logo and colour', async () => {
  const calls: Call[] = [];
  const plaid = createPlaidClient(CONFIG, fakeFetch(200, { institution: { institution_id: 'ins_1', name: 'Bank' } }, calls));
  assert.equal((await plaid.getInstitution('ins_1')).name, 'Bank');
  const body = JSON.parse(String(calls[0].init.body));
  assert.deepEqual(body.options, { include_optional_metadata: true });
});

test('remove item: calls /item/remove', async () => {
  const calls: Call[] = [];
  const plaid = createPlaidClient(CONFIG, fakeFetch(200, { request_id: 'r' }, calls));
  await plaid.removeItem('access-sandbox-1');
  assert.equal(calls[0].url, 'https://sandbox.plaid.com/item/remove');
});
