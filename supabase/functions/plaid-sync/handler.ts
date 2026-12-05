// plaid-sync: request handling (testable in Node with fakes).
//
// Called by the web app's "Sync now" button, and right after a bank is
// connected. Body (optional): { "plaid_item_id": "<our uuid>" } to sync
// one bank; otherwise every connected bank for the signed-in user.
//
// For each bank login:
//  1. Ask Plaid for everything that changed since the saved cursor.
//  2. Save accounts and balances, then added/modified transactions,
//     then delete removed ones (e.g. a pending charge that has posted).
//  3. Only then save the new cursor, so a failure never skips anything.
//  4. Log the run in sync_runs.
import { errorResponse, json, preflight } from '../_shared/http.ts';
import { PlaidApiError, type PlaidClient, type SyncTransactionsResponse } from '../_shared/plaid-client.ts';
import {
  buildCategoryResolver,
  filterSyncPages,
  importsTransactions,
  localDate,
  mapAccountType,
  planSync,
  toAccountRow,
  toBalanceHistoryRow,
  toTransactionRow,
  type PlaidAccount,
  type PlaidPersonalFinanceCategory,
  type TransactionRow,
} from '../_shared/plaid-transform.ts';
import type { MoneyMateDb, PlaidItemRecord } from '../_shared/db.ts';

export interface SyncDeps {
  getUserId: (req: Request) => Promise<string | null>;
  plaid: Pick<PlaidClient, 'syncTransactions' | 'getAccounts'>;
  db: MoneyMateDb;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string, details?: Record<string, unknown>) => void;
  /** Right after connecting, Plaid may need a few seconds. Retry this many times. */
  notReadyRetries?: number;
  notReadyDelayMs?: number;
}

export type ItemSyncStatus = 'synced' | 'still_fetching' | 'login_required' | 'error';

export interface ItemSyncResult {
  plaid_item_id: string;
  status: ItemSyncStatus;
  added: number;
  modified: number;
  removed: number;
  last_synced_at: string | null;
  message?: string;
}

// ---------------------------------------------------------------------
// Fetch every page of one sync run
// ---------------------------------------------------------------------

export const MUTATION_DURING_PAGINATION = 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION';

/**
 * Calls /transactions/sync until has_more is false. If Plaid says the
 * data changed mid-way, starts again from the original cursor (Plaid's
 * documented fix), up to maxRestarts times.
 */
export async function fetchAllPages(
  sync: (accessToken: string, cursor: string | null) => Promise<SyncTransactionsResponse>,
  accessToken: string,
  startCursor: string | null,
  opts: { maxRestarts?: number; maxPages?: number } = {},
): Promise<{ pages: SyncTransactionsResponse[]; accounts: PlaidAccount[] | undefined; updateStatus: string | undefined }> {
  const maxRestarts = opts.maxRestarts ?? 3;
  const maxPages = opts.maxPages ?? 100;
  let restarts = 0;

  while (true) {
    const pages: SyncTransactionsResponse[] = [];
    let cursor = startCursor;
    let accounts: PlaidAccount[] | undefined;
    let updateStatus: string | undefined;
    try {
      while (true) {
        if (pages.length >= maxPages) throw new Error(`Stopped after ${maxPages} pages`);
        const page = await sync(accessToken, cursor);
        pages.push(page);
        accounts = page.accounts ?? accounts;
        updateStatus = page.transactions_update_status ?? updateStatus;
        cursor = page.next_cursor;
        if (!page.has_more) return { pages, accounts, updateStatus };
      }
    } catch (e) {
      if (e instanceof PlaidApiError && e.errorCode === MUTATION_DURING_PAGINATION && restarts < maxRestarts) {
        restarts++;
        continue;
      }
      throw e;
    }
  }
}

// ---------------------------------------------------------------------
// Sync one bank login
// ---------------------------------------------------------------------

interface SyncContext {
  userId: string;
  resolveCategory: (pfc?: PlaidPersonalFinanceCategory | null) => string;
  timezone: string | null;
}

async function syncItem(item: PlaidItemRecord, ctx: SyncContext, deps: SyncDeps): Promise<ItemSyncResult> {
  const { db, plaid } = deps;
  const log = deps.log ?? ((m, d) => console.error(m, d ?? ''));
  const now = (deps.now ?? (() => new Date()))();
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retries = deps.notReadyRetries ?? 3;
  const delayMs = deps.notReadyDelayMs ?? 3000;

  const base = { plaid_item_id: item.id, added: 0, modified: 0, removed: 0, last_synced_at: null };
  const isFirstSync = !item.transactions_cursor; // read once, before anything is saved
  const runId = await db.startSyncRun(ctx.userId, item.id);

  try {
    const accessToken = await db.getAccessToken(item.id);
    if (!accessToken) {
      await db.markItemProblem(item.id, 'error', 'ACCESS_TOKEN_MISSING');
      await db.finishSyncRun(runId, { status: 'error', added: 0, modified: 0, removed: 0, error_message: 'ACCESS_TOKEN_MISSING' });
      return { ...base, status: 'error', message: 'Please disconnect and reconnect this bank.' };
    }

    // 1. Fetch. On the very first sync Plaid may still be pulling the
    //    history ("NOT_READY"), so wait a few seconds and try again.
    let fetched = await fetchAllPages(plaid.syncTransactions, accessToken, item.transactions_cursor);
    let plan = planSync(fetched.pages);
    const isEmptyFirstSync = () =>
      isFirstSync &&
      fetched.updateStatus === 'NOT_READY' &&
      plan.upserts.length === 0 &&
      plan.removedIds.length === 0;
    for (let attempt = 0; isEmptyFirstSync() && attempt < retries; attempt++) {
      await sleep(delayMs);
      fetched = await fetchAllPages(plaid.syncTransactions, accessToken, item.transactions_cursor);
      plan = planSync(fetched.pages);
    }
    if (isEmptyFirstSync()) {
      // Don't save the cursor: next time we start from the beginning again.
      await db.finishSyncRun(runId, { status: 'success', added: 0, modified: 0, removed: 0 });
      return { ...base, status: 'still_fetching', message: 'Your bank is still sending transactions. Try again in a minute.' };
    }

    // 2a. Accounts and balances first, so every transaction has an account.
    const accounts = fetched.accounts ?? (await plaid.getAccounts(accessToken)).accounts;
    const saved = await db.upsertAccounts(
      accounts.map((a) => toAccountRow(a, { userId: ctx.userId, plaidItemId: item.id, now })),
    );
    const accountIdByPlaidId = new Map(saved.map((s) => [s.plaid_account_id, s.id]));

    // 2b. Transactions, only from checking, savings and credit card
    //     accounts. Loan/other accounts keep their balances (above) but
    //     their transactions would distort money in/out.
    const importable = new Set(
      accounts.filter((a) => importsTransactions(mapAccountType(a.type, a.subtype))).map((a) => a.account_id),
    );
    const nothingFromPlaid = plan.upserts.length === 0 && plan.removedIds.length === 0; // before filtering
    const skippedByType = plan.upserts.filter((t) => !importable.has(t.account_id)).length;
    if (skippedByType > 0) log('plaid-sync: skipped transactions from loan/other accounts', { count: skippedByType });
    plan = planSync(filterSyncPages(fetched.pages, importable));

    const rows: TransactionRow[] = [];
    for (const txn of plan.upserts) {
      const row = toTransactionRow(txn, { userId: ctx.userId, accountIdByPlaidId, resolveCategory: ctx.resolveCategory });
      if (row) rows.push(row);
      else log('plaid-sync: skipped transaction for unknown account', { accountId: txn.account_id });
    }
    await db.upsertTransactions(rows);
    if (plan.removedIds.length > 0) await db.deleteTransactions(ctx.userId, plan.removedIds);

    // 3. Everything is saved: now it is safe to move the bookmark.
    await db.saveSyncSuccess(item.id, plan.nextCursor, now);

    // Today's balances: nice to have.
    try {
      const asOfDate = localDate(now, ctx.timezone);
      await db.upsertBalanceHistory(
        accounts
          .filter((a) => accountIdByPlaidId.has(a.account_id))
          .map((a) => toBalanceHistoryRow(a, { userId: ctx.userId, accountId: accountIdByPlaidId.get(a.account_id)!, asOfDate })),
      );
    } catch (e) {
      log('plaid-sync: balance history not saved, continuing', { message: (e as Error)?.message });
    }

    // 4. Log the run.
    await db.finishSyncRun(runId, { status: 'success', ...plan.counts });

    // Seen in real Sandbox: the very first sync can say "complete" yet
    // arrive empty, with the history following moments later. The cursor
    // is saved (nothing is lost), but tell the user to check back.
    if (isFirstSync && nothingFromPlaid) {
      return {
        ...base,
        status: 'still_fetching',
        last_synced_at: now.toISOString(),
        message: 'Your bank is still sending transactions. Try again in a minute.',
      };
    }

    return {
      ...base,
      status: 'synced',
      added: plan.counts.added,
      modified: plan.counts.modified,
      removed: plan.counts.removed,
      last_synced_at: now.toISOString(),
    };
  } catch (e) {
    const code = e instanceof PlaidApiError ? e.errorCode : 'INTERNAL';
    log('plaid-sync: sync failed', {
      itemId: item.id,
      errorCode: code,
      requestId: e instanceof PlaidApiError ? e.requestId : undefined,
      message: e instanceof PlaidApiError ? undefined : (e as Error)?.message,
    });

    let status: ItemSyncStatus = 'error';
    let message = "We couldn't update this bank right now. Please try again in a minute.";
    try {
      if (code === 'ITEM_LOGIN_REQUIRED') {
        status = 'login_required';
        message = 'Your bank needs you to log in again.';
        await db.markItemProblem(item.id, 'login_required', code);
      } else if (e instanceof PlaidApiError) {
        await db.markItemProblem(item.id, 'error', code);
      }
      await db.finishSyncRun(runId, {
        status: 'error',
        added: 0,
        modified: 0,
        removed: 0,
        error_message: e instanceof PlaidApiError ? code : (e as Error)?.message ?? code,
      });
    } catch (logErr) {
      log('plaid-sync: could not record the failure', { message: (logErr as Error)?.message });
    }
    return { ...base, status, message };
  }
}

// ---------------------------------------------------------------------
// The request
// ---------------------------------------------------------------------

export async function handleSync(req: Request, deps: SyncDeps): Promise<Response> {
  const log = deps.log ?? ((m, d) => console.error(m, d ?? ''));
  const { db } = deps;

  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return errorResponse(405, 'Please use POST.');

  let userId: string | null = null;
  try {
    userId = await deps.getUserId(req);
  } catch (e) {
    log('plaid-sync: sign-in check failed', { message: (e as Error).message });
  }
  if (!userId) return errorResponse(401, 'Please sign in again.');

  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => ({}));
  const onlyItem = body?.plaid_item_id;
  if (onlyItem !== undefined && typeof onlyItem !== 'string') {
    return errorResponse(400, 'plaid_item_id must be text.');
  }

  try {
    const items = await db.listPlaidItems(userId, onlyItem);
    if (onlyItem && items.length === 0) return errorResponse(404, "We couldn't find that bank connection.");
    if (items.length === 0) return json({ ok: true, items: [], message: 'No bank connected yet.' });

    const { entries, otherCategoryId } = await db.getCategoryMap();
    const ctx: SyncContext = {
      userId,
      resolveCategory: buildCategoryResolver(entries, otherCategoryId),
      timezone: await db.getUserTimezone(userId).catch(() => null),
    };

    const results: ItemSyncResult[] = [];
    for (const item of items) results.push(await syncItem(item, ctx, deps));

    return json({ ok: results.every((r) => r.status === 'synced' || r.status === 'still_fetching'), items: results });
  } catch (e) {
    log('plaid-sync: could not start sync', { message: (e as Error)?.message });
    return errorResponse(500, "We couldn't update your transactions right now. Please try again.");
  }
}
