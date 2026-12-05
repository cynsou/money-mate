// =====================================================================
// MoneyMate – Feature 3: small Plaid API client
//
// Used only inside Supabase Edge Functions (server side). The keys come
// from Supabase secrets and are sent to Plaid in request headers, so
// they never appear in a request body, a log line or a response.
//
// No Deno globals, so it can be tested in Node with a fake fetch.
// =====================================================================

import type { PlaidAccount, PlaidInstitution, PlaidSyncPage } from './plaid-transform.ts';

export interface SyncTransactionsResponse extends PlaidSyncPage {
  /** Latest accounts and balances for the bank login. */
  accounts?: PlaidAccount[];
  /** NOT_READY right after connecting, until Plaid has pulled the history. */
  transactions_update_status?: 'NOT_READY' | 'INITIAL_UPDATE_COMPLETE' | 'HISTORICAL_UPDATE_COMPLETE' | string;
}

export type PlaidEnv = 'sandbox' | 'production';

export const PLAID_BASE_URLS: Record<PlaidEnv, string> = {
  sandbox: 'https://sandbox.plaid.com',
  production: 'https://production.plaid.com',
};

export interface PlaidConfig {
  clientId: string;
  secret: string;
  env: PlaidEnv;
}

/** Something is wrong with our own setup (missing or bad secrets). */
export class PlaidConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlaidConfigError';
  }
}

/** Plaid answered with an error, or could not be reached. */
export class PlaidApiError extends Error {
  status: number; // HTTP status, or 0 if Plaid could not be reached
  errorType: string;
  errorCode: string;
  requestId: string | null; // quote this to Plaid support

  constructor(status: number, errorType: string, errorCode: string, requestId: string | null, message: string) {
    super(message);
    this.name = 'PlaidApiError';
    this.status = status;
    this.errorType = errorType;
    this.errorCode = errorCode;
    this.requestId = requestId;
  }
}

/**
 * Reads PLAID_CLIENT_ID, PLAID_SECRET and PLAID_ENV.
 * Pass (name) => Deno.env.get(name) from an Edge Function.
 */
export function plaidConfigFromEnv(getEnv: (name: string) => string | undefined): PlaidConfig {
  const clientId = getEnv('PLAID_CLIENT_ID')?.trim();
  const secret = getEnv('PLAID_SECRET')?.trim();
  const env = (getEnv('PLAID_ENV') ?? 'sandbox').trim().toLowerCase();

  if (!clientId || !secret) {
    throw new PlaidConfigError(
      'Plaid keys are missing. Add PLAID_CLIENT_ID and PLAID_SECRET as Supabase Edge Function secrets.',
    );
  }
  if (env !== 'sandbox' && env !== 'production') {
    throw new PlaidConfigError(`PLAID_ENV must be "sandbox" or "production", not "${env}".`);
  }
  return { clientId, secret, env };
}

export interface LinkTokenResult {
  link_token: string;
  expiration: string;
  environment: PlaidEnv;
}

export function createPlaidClient(config: PlaidConfig, fetchFn: typeof fetch = fetch) {
  const baseUrl = PLAID_BASE_URLS[config.env];

  async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
    let res: Response;
    try {
      res = await fetchFn(baseUrl + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'PLAID-CLIENT-ID': config.clientId,
          'PLAID-SECRET': config.secret,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new PlaidApiError(0, 'NETWORK', 'NETWORK_ERROR', null, `Could not reach Plaid (${path})`);
    }

    // deno-lint-ignore no-explicit-any
    const data: any = await res.json().catch(() => null);
    if (!res.ok) {
      throw new PlaidApiError(
        res.status,
        data?.error_type ?? 'UNKNOWN',
        data?.error_code ?? 'UNKNOWN',
        data?.request_id ?? null,
        data?.error_message ?? `Plaid returned HTTP ${res.status} for ${path}`,
      );
    }
    return data as T;
  }

  return {
    env: config.env,
    post,

    /** Step 1 of connecting a bank: a short-lived token for the Plaid Link popup. */
    async createLinkToken(input: { clientUserId: string }): Promise<LinkTokenResult> {
      const data = await post<{ link_token: string; expiration: string }>('/link/token/create', {
        client_name: 'MoneyMate',
        user: { client_user_id: input.clientUserId }, // our user uuid, never an email or name
        products: ['transactions'],
        country_codes: ['US'], // Decision 5: US only
        language: 'en',
        transactions: { days_requested: 90 },
      });
      return { link_token: data.link_token, expiration: data.expiration, environment: config.env };
    },

    /** Step 2: swap the one-time public_token from the popup for a lasting access_token. */
    async exchangePublicToken(publicToken: string): Promise<{ access_token: string; item_id: string }> {
      const data = await post<{ access_token: string; item_id: string }>('/item/public_token/exchange', {
        public_token: publicToken,
      });
      return { access_token: data.access_token, item_id: data.item_id };
    },

    /** Accounts and balances for one bank login. */
    async getAccounts(accessToken: string): Promise<{ accounts: PlaidAccount[]; institutionId: string | null }> {
      const data = await post<{ accounts: PlaidAccount[]; item: { institution_id?: string | null } }>('/accounts/get', {
        access_token: accessToken,
      });
      return { accounts: data.accounts, institutionId: data.item?.institution_id ?? null };
    },

    /** Bank name, logo and colour (for the "Connected to …" screen). */
    async getInstitution(institutionId: string): Promise<PlaidInstitution> {
      const data = await post<{ institution: PlaidInstitution }>('/institutions/get_by_id', {
        institution_id: institutionId,
        country_codes: ['US'],
        options: { include_optional_metadata: true },
      });
      return data.institution;
    },

    /**
     * One page of "what changed since cursor". Leave cursor null on the
     * first sync to get the full history.
     */
    async syncTransactions(accessToken: string, cursor: string | null): Promise<SyncTransactionsResponse> {
      const body: Record<string, unknown> = { access_token: accessToken, count: 500 };
      if (cursor) body['cursor'] = cursor;
      return await post<SyncTransactionsResponse>('/transactions/sync', body);
    },

    /** Disconnect: Plaid stops sharing data and the access_token stops working. */
    async removeItem(accessToken: string): Promise<void> {
      await post('/item/remove', { access_token: accessToken });
    },
  };
}

export type PlaidClient = ReturnType<typeof createPlaidClient>;
