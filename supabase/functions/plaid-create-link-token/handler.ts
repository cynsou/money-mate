// plaid-create-link-token: request handling, kept separate from
// index.ts so it can be tested in Node with fake sign-in and Plaid.
import { errorResponse, json, preflight } from '../_shared/http.ts';
import { PlaidApiError, PlaidConfigError, type LinkTokenResult } from '../_shared/plaid-client.ts';

export interface CreateLinkTokenDeps {
  getUserId: (req: Request) => Promise<string | null>;
  createLinkToken: (clientUserId: string) => Promise<LinkTokenResult>;
  log?: (message: string, details?: Record<string, unknown>) => void;
}

export async function handleCreateLinkToken(req: Request, deps: CreateLinkTokenDeps): Promise<Response> {
  const log = deps.log ?? ((m, d) => console.error(m, d ?? ''));

  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return errorResponse(405, 'Please use POST.');

  let userId: string | null = null;
  try {
    userId = await deps.getUserId(req);
  } catch (e) {
    log('plaid-create-link-token: sign-in check failed', { message: (e as Error).message });
  }
  if (!userId) return errorResponse(401, 'Please sign in again to connect a bank.');

  try {
    const result = await deps.createLinkToken(userId);
    // Only what the browser needs. Nothing else from Plaid goes back.
    return json({
      link_token: result.link_token,
      expiration: result.expiration,
      environment: result.environment, // lets the app show a "Test bank (sandbox)" badge
    });
  } catch (e) {
    if (e instanceof PlaidConfigError) {
      log('plaid-create-link-token: setup problem', { message: e.message });
      return errorResponse(500, "Bank connection isn't set up yet. Please tell the MoneyMate team.");
    }
    if (e instanceof PlaidApiError) {
      // error_code and request_id are safe to log and help with debugging.
      log('plaid-create-link-token: Plaid error', {
        status: e.status,
        errorType: e.errorType,
        errorCode: e.errorCode,
        requestId: e.requestId,
      });
      return errorResponse(502, "We couldn't reach the bank connection service. Please try again in a minute.");
    }
    log('plaid-create-link-token: unexpected error', { message: (e as Error)?.message });
    return errorResponse(500, 'Something went wrong. Please try again.');
  }
}
