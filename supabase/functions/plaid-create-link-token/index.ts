// Edge Function: plaid-create-link-token
// Called by the web app when the user taps "Connect a bank". Returns a
// short-lived link_token that opens Plaid's connection popup.
// Needs Supabase secrets PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV.
import { getUserIdFromRequest } from '../_shared/auth.ts';
import { createPlaidClient, plaidConfigFromEnv } from '../_shared/plaid-client.ts';
import { handleCreateLinkToken } from './handler.ts';

Deno.serve((req) =>
  handleCreateLinkToken(req, {
    getUserId: getUserIdFromRequest,
    createLinkToken: (userId) => {
      const plaid = createPlaidClient(plaidConfigFromEnv((name) => Deno.env.get(name)));
      return plaid.createLinkToken({ clientUserId: userId });
    },
  })
);
