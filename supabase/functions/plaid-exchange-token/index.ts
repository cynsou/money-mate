// Edge Function: plaid-exchange-token
// Called by the web app after the user finishes Plaid's popup, with
// { "public_token": "public-sandbox-...", "institution_name": "..." }.
// Needs migration 002 and the secrets PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV.
import { getUserIdFromRequest } from '../_shared/auth.ts';
import { createServiceDb } from '../_shared/db.ts';
import { createPlaidClient, plaidConfigFromEnv, PlaidConfigError } from '../_shared/plaid-client.ts';
import { errorResponse, preflight } from '../_shared/http.ts';
import { handleExchangeToken } from './handler.ts';

Deno.serve((req) => {
  if (req.method === 'OPTIONS') return preflight();
  let plaid;
  try {
    plaid = createPlaidClient(plaidConfigFromEnv((name) => Deno.env.get(name)));
  } catch (e) {
    if (e instanceof PlaidConfigError) {
      console.error('plaid-exchange-token: setup problem', e.message);
      return errorResponse(500, "Bank connection isn't set up yet. Please tell the MoneyMate team.");
    }
    throw e;
  }
  return handleExchangeToken(req, { getUserId: getUserIdFromRequest, plaid, db: createServiceDb() });
});
