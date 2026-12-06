// plaid-exchange-token: request handling (testable in Node with fakes).
//
// Called by the web app right after the user finishes Plaid's popup.
// 1. Swap the one-time public_token for a lasting access_token.
// 2. Save the bank, the bank login (plaid_items) and the token (private).
// 3. Save the accounts and today's balances.
// The access_token never leaves the server.
import { errorResponse, json, preflight } from '../_shared/http.ts';
import { PlaidApiError, type PlaidClient } from '../_shared/plaid-client.ts';
import { localDate, toAccountRow, toBalanceHistoryRow, toInstitutionRow } from '../_shared/plaid-transform.ts';
import type { MoneyMateDb } from '../_shared/db.ts';

export interface ExchangeTokenDeps {
  getUserId: (req: Request) => Promise<string | null>;
  plaid: Pick<PlaidClient, 'env' | 'exchangePublicToken' | 'getAccounts' | 'getInstitution' | 'removeItem'>;
  db: MoneyMateDb;
  now?: () => Date;
  log?: (message: string, details?: Record<string, unknown>) => void;
}

function plaidDetails(e: unknown): Record<string, unknown> {
  if (e instanceof PlaidApiError) {
    return { status: e.status, errorType: e.errorType, errorCode: e.errorCode, requestId: e.requestId };
  }
  return { message: (e as Error)?.message };
}

export async function handleExchangeToken(req: Request, deps: ExchangeTokenDeps): Promise<Response> {
  const log = deps.log ?? ((m, d) => console.error(m, d ?? ''));
  const now = (deps.now ?? (() => new Date()))();
  const { plaid, db } = deps;

  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return errorResponse(405, 'Please use POST.');

  // --- Who is this? ---------------------------------------------------
  let userId: string | null = null;
  try {
    userId = await deps.getUserId(req);
  } catch (e) {
    log('plaid-exchange-token: sign-in check failed', { message: (e as Error).message });
  }
  if (!userId) return errorResponse(401, 'Please sign in again to connect a bank.');

  // --- What did the popup give us? -------------------------------------
  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => null);
  const publicToken = typeof body?.public_token === 'string' ? body.public_token.trim() : '';
  if (!publicToken.startsWith('public-')) {
    return errorResponse(400, 'The bank connection did not finish. Please try connecting again.');
  }

  // --- 1. Exchange the token -------------------------------------------
  let accessToken: string;
  let plaidItemId: string;
  try {
    const exchanged = await plaid.exchangePublicToken(publicToken);
    accessToken = exchanged.access_token;
    plaidItemId = exchanged.item_id;
  } catch (e) {
    log('plaid-exchange-token: exchange failed', plaidDetails(e));
    return errorResponse(502, "We couldn't finish connecting your bank. Please try again.");
  }

  // --- 2 and 3. Save everything ------------------------------------------
  // If anything here fails, disconnect at Plaid so no orphan connection
  // is left behind that we have no record of.
  try {
    const { accounts, institutionId } = await plaid.getAccounts(accessToken);

    // Bank name and logo are nice to have, never a reason to fail.
    let institutionName: string = typeof body?.institution_name === 'string' ? body.institution_name : 'Your bank';
    let savedInstitutionId: string | null = null;
    if (institutionId) {
      try {
        const inst = await plaid.getInstitution(institutionId);
        await db.upsertInstitution(toInstitutionRow(inst));
        institutionName = inst.name;
        savedInstitutionId = inst.institution_id;
      } catch (e) {
        log('plaid-exchange-token: bank details unavailable, continuing', plaidDetails(e));
      }
    }

    const itemRowId = await db.upsertPlaidItem({
      user_id: userId,
      plaid_item_id: plaidItemId,
      institution_id: savedInstitutionId,
      environment: plaid.env,
    });
    await db.storeAccessToken(itemRowId, accessToken);

    const saved = await db.upsertAccounts(
      accounts.map((a) => toAccountRow(a, { userId: userId!, plaidItemId: itemRowId, now })),
    );

    // Today's balances and the audit entry: best effort, logged if they fail.
    try {
      const timezone = await db.getUserTimezone(userId).catch(() => null);
      const asOfDate = localDate(now, timezone);
      const idByPlaidId = new Map(saved.map((s) => [s.plaid_account_id, s.id]));
      const history = accounts
        .filter((a) => idByPlaidId.has(a.account_id))
        .map((a) => toBalanceHistoryRow(a, { userId: userId!, accountId: idByPlaidId.get(a.account_id)!, asOfDate }));
      await db.upsertBalanceHistory(history);
    } catch (e) {
      log('plaid-exchange-token: balance history not saved, continuing', { message: (e as Error)?.message });
    }
    try {
      await db.writeAudit({
        user_id: userId,
        action: 'bank_linked',
        table_name: 'plaid_items',
        record_id: itemRowId,
        details: { institution_id: savedInstitutionId, account_count: saved.length, environment: plaid.env },
      });
    } catch (e) {
      log('plaid-exchange-token: audit entry not saved, continuing', { message: (e as Error)?.message });
    }

    return json({
      ok: true,
      plaid_item_id: itemRowId,
      institution_name: institutionName,
      environment: plaid.env,
      accounts: saved.map((s) => ({ id: s.id, name: s.name, mask: s.mask, type: s.type })),
    });
  } catch (e) {
    log('plaid-exchange-token: saving failed, disconnecting at Plaid', plaidDetails(e));
    try {
      await plaid.removeItem(accessToken);
    } catch (removeErr) {
      log('plaid-exchange-token: could not disconnect at Plaid', plaidDetails(removeErr));
    }
    const status = e instanceof PlaidApiError ? 502 : 500;
    return errorResponse(status, "We couldn't finish connecting your bank. Please try again.");
  }
}
