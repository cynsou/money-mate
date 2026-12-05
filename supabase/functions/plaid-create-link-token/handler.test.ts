// Tests for the plaid-create-link-token handler, with fake sign-in and Plaid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleCreateLinkToken, type CreateLinkTokenDeps } from './handler.ts';
import { PlaidApiError, PlaidConfigError } from '../_shared/plaid-client.ts';

const URL = 'https://example.supabase.co/functions/v1/plaid-create-link-token';
const post = () => new Request(URL, { method: 'POST', headers: { Authorization: 'Bearer user-jwt' } });

function deps(overrides: Partial<CreateLinkTokenDeps> = {}): CreateLinkTokenDeps {
  return {
    getUserId: async () => 'user-uuid-1',
    createLinkToken: async () => ({ link_token: 'link-sandbox-abc', expiration: '2026-12-04T16:00:00Z', environment: 'sandbox' }),
    log: () => {},
    ...overrides,
  };
}

test('browser preflight (OPTIONS) is answered with CORS headers', async () => {
  const res = await handleCreateLinkToken(new Request(URL, { method: 'OPTIONS' }), deps());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
});

test('GET is refused', async () => {
  const res = await handleCreateLinkToken(new Request(URL, { method: 'GET' }), deps());
  assert.equal(res.status, 405);
});

test('not signed in: 401 with a friendly message, Plaid never called', async () => {
  let plaidCalled = false;
  const res = await handleCreateLinkToken(
    post(),
    deps({
      getUserId: async () => null,
      createLinkToken: async () => {
        plaidCalled = true;
        throw new Error('should not be called');
      },
    }),
  );
  assert.equal(res.status, 401);
  assert.match((await res.json()).error, /sign in/i);
  assert.equal(plaidCalled, false);
});

test('sign-in check crashing is treated as not signed in', async () => {
  const res = await handleCreateLinkToken(post(), deps({ getUserId: async () => { throw new Error('auth down'); } }));
  assert.equal(res.status, 401);
});

test('success: returns only link_token, expiration and environment', async () => {
  let usedId = '';
  const res = await handleCreateLinkToken(
    post(),
    deps({
      createLinkToken: async (id) => {
        usedId = id;
        return { link_token: 'link-sandbox-abc', expiration: '2026-12-04T16:00:00Z', environment: 'sandbox' };
      },
    }),
  );
  assert.equal(res.status, 200);
  assert.equal(usedId, 'user-uuid-1', 'Plaid gets our user id');
  assert.deepEqual(await res.json(), {
    link_token: 'link-sandbox-abc',
    expiration: '2026-12-04T16:00:00Z',
    environment: 'sandbox',
  });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
});

test('Plaid error: 502 with a friendly message and no raw Plaid details', async () => {
  const res = await handleCreateLinkToken(
    post(),
    deps({
      createLinkToken: async () => {
        throw new PlaidApiError(400, 'INVALID_INPUT', 'INVALID_API_KEYS', 'req-123', 'invalid client_id or secret provided');
      },
    }),
  );
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.doesNotMatch(text, /INVALID_API_KEYS|req-123|client_id|secret/);
});

test('missing secrets: 500 that says setup is incomplete', async () => {
  const res = await handleCreateLinkToken(
    post(),
    deps({ createLinkToken: async () => { throw new PlaidConfigError('Plaid keys are missing.'); } }),
  );
  assert.equal(res.status, 500);
  assert.match((await res.json()).error, /isn't set up/);
});

test('errors are logged with Plaid code and request id for debugging', async () => {
  const logged: Array<Record<string, unknown> | undefined> = [];
  await handleCreateLinkToken(
    post(),
    deps({
      log: (_m, d) => logged.push(d),
      createLinkToken: async () => {
        throw new PlaidApiError(500, 'API_ERROR', 'INTERNAL_SERVER_ERROR', 'req-9', 'boom');
      },
    }),
  );
  assert.equal(logged[0]?.errorCode, 'INTERNAL_SERVER_ERROR');
  assert.equal(logged[0]?.requestId, 'req-9');
});
