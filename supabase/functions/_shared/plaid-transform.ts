// =====================================================================
// MoneyMate – Feature 3: Plaid -> MoneyMate conversion logic
//
// Pure functions only: no network, no database. The Edge Functions
// (plaid-exchange-token, plaid-sync) call these to turn Plaid's
// responses into rows for the tables in mm_schema_v1.sql.
//
// Runs in both Deno (Supabase Edge Functions) and Node (tests), so it
// has no imports and uses only plain TypeScript.
// =====================================================================

// ---------------------------------------------------------------------
// Plaid response shapes (only the fields we use)
// ---------------------------------------------------------------------

export interface PlaidPersonalFinanceCategory {
  primary: string;
  detailed: string;
}

export interface PlaidTransaction {
  transaction_id: string;
  pending_transaction_id?: string | null;
  account_id: string;
  amount: number; // Plaid: POSITIVE = money out
  iso_currency_code?: string | null;
  date: string; // YYYY-MM-DD
  authorized_date?: string | null;
  name?: string | null;
  merchant_name?: string | null;
  payment_channel?: string | null;
  pending: boolean;
  personal_finance_category?: PlaidPersonalFinanceCategory | null;
}

export interface PlaidAccount {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  type: string; // depository, credit, loan, investment, other
  subtype?: string | null; // checking, savings, credit card, ...
  balances: {
    current: number | null;
    available: number | null;
    limit?: number | null;
    iso_currency_code?: string | null;
  };
}

export interface PlaidInstitution {
  institution_id: string;
  name: string;
  url?: string | null;
  primary_color?: string | null;
  logo?: string | null; // base64 PNG, only with include_optional_metadata
}

export interface PlaidSyncPage {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string }[];
  next_cursor: string;
  has_more: boolean;
}

// ---------------------------------------------------------------------
// Rows for our tables (column names match mm_schema_v1.sql)
// ---------------------------------------------------------------------

export type AccountType = 'checking' | 'savings' | 'credit_card' | 'loan' | 'other';

export interface AccountRow {
  user_id: string;
  plaid_item_id: string; // our plaid_items.id (uuid), not Plaid's item_id
  plaid_account_id: string;
  name: string;
  official_name: string | null;
  mask: string | null;
  type: AccountType;
  subtype: string | null;
  current_balance: number | null;
  available_balance: number | null;
  credit_limit: number | null;
  currency: string;
  is_manual: false;
  balance_updated_at: string;
}

// Deliberately has NO user_category_id, notes, is_excluded or
// recurring_item_id: those belong to the user, and leaving them out of
// the upsert means a re-sync never overwrites the user's changes.
export interface TransactionRow {
  user_id: string;
  account_id: string; // our accounts.id (uuid)
  source: 'plaid';
  plaid_transaction_id: string;
  pending_transaction_id: string | null;
  amount: number; // OURS: NEGATIVE = money out
  currency: string;
  transaction_date: string;
  authorized_date: string | null;
  name: string;
  merchant_name: string | null;
  payment_channel: string | null;
  plaid_primary_category: string | null;
  plaid_detailed_category: string | null;
  category_id: string;
  is_pending: boolean;
}

export interface CategoryMapEntry {
  plaid_primary_category: string;
  plaid_detailed_category: string | null;
  category_id: string;
}

// ---------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------

/** Round to whole cents, and never return -0. */
export function roundCents(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Plaid says POSITIVE = money out. We say NEGATIVE = money out.
 * This is the one place the sign is flipped.
 */
export function toMoneyMateAmount(plaidAmount: number): number {
  if (!Number.isFinite(plaidAmount)) {
    throw new Error(`Invalid Plaid amount: ${plaidAmount}`);
  }
  return roundCents(-plaidAmount);
}

function nullableCents(value: number | null | undefined): number | null {
  return value === null || value === undefined ? null : roundCents(value);
}

// ---------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------

export function mapAccountType(type: string, subtype?: string | null): AccountType {
  const t = (type ?? '').toLowerCase();
  const s = (subtype ?? '').toLowerCase();
  if (t === 'depository' && s === 'checking') return 'checking';
  if (t === 'depository' && s === 'savings') return 'savings';
  if (t === 'credit') return 'credit_card';
  if (t === 'loan') return 'loan';
  return 'other';
}

/**
 * Account types whose transactions we import. Loan and "other" accounts
 * (investments, CDs, HSAs...) still get their account row and balances,
 * but not their transactions: in real Sandbox, loan-account credits
 * inflated "money in" to $77k, which is meaningless for everyday spending.
 */
export const TRANSACTION_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set<AccountType>([
  'checking',
  'savings',
  'credit_card',
]);

export function importsTransactions(type: AccountType): boolean {
  return TRANSACTION_ACCOUNT_TYPES.has(type);
}

/** Keep only the last 4 characters: we never store a full account number. */
export function safeMask(mask?: string | null): string | null {
  if (!mask) return null;
  return mask.slice(-4);
}

export function toAccountRow(
  account: PlaidAccount,
  ctx: { userId: string; plaidItemId: string; now?: Date },
): AccountRow {
  return {
    user_id: ctx.userId,
    plaid_item_id: ctx.plaidItemId,
    plaid_account_id: account.account_id,
    name: account.name,
    official_name: account.official_name ?? null,
    mask: safeMask(account.mask),
    type: mapAccountType(account.type, account.subtype),
    subtype: account.subtype ?? null,
    // Balances are stored as Plaid reports them. For a credit card,
    // Plaid's "current" is the amount owed (a positive number).
    current_balance: nullableCents(account.balances.current),
    available_balance: nullableCents(account.balances.available),
    credit_limit: nullableCents(account.balances.limit),
    currency: account.balances.iso_currency_code ?? 'USD',
    is_manual: false,
    balance_updated_at: (ctx.now ?? new Date()).toISOString(),
  };
}

export interface BalanceHistoryRow {
  user_id: string;
  account_id: string; // our accounts.id (uuid)
  as_of_date: string; // YYYY-MM-DD in the user's timezone
  current_balance: number | null;
  available_balance: number | null;
}

/** Today's balance snapshot. One row per account per day (unique in the schema). */
export function toBalanceHistoryRow(
  account: PlaidAccount,
  ctx: { userId: string; accountId: string; asOfDate: string },
): BalanceHistoryRow {
  return {
    user_id: ctx.userId,
    account_id: ctx.accountId,
    as_of_date: ctx.asOfDate,
    current_balance: nullableCents(account.balances.current),
    available_balance: nullableCents(account.balances.available),
  };
}

// ---------------------------------------------------------------------
// Institutions (banks)
// ---------------------------------------------------------------------

export interface InstitutionRow {
  id: string; // Plaid institution_id
  name: string;
  logo_url: string | null;
  primary_color: string | null;
  website: string | null;
}

export function toInstitutionRow(inst: PlaidInstitution): InstitutionRow {
  return {
    id: inst.institution_id,
    name: inst.name,
    // Plaid sends the logo as base64; a data URL works directly in an <img>.
    logo_url: inst.logo ? `data:image/png;base64,${inst.logo}` : null,
    primary_color: inst.primary_color ?? null,
    website: inst.url ?? null,
  };
}

// ---------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------

/**
 * The calendar date (YYYY-MM-DD) in a timezone, e.g. what "today" is for
 * a student in New York even when the server runs on UTC.
 * Falls back to America/New_York (the schema default) for a bad timezone.
 */
export function localDate(now: Date, timeZone: string | null | undefined): string {
  const format = (tz: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  try {
    return format(timeZone || 'America/New_York');
  } catch {
    return format('America/New_York');
  }
}

// ---------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------

/**
 * Builds a lookup from rows of public.plaid_category_map.
 * Order: detailed match first, then primary-only match, then "Other".
 */
export function buildCategoryResolver(
  entries: CategoryMapEntry[],
  otherCategoryId: string,
): (pfc?: PlaidPersonalFinanceCategory | null) => string {
  const byDetailed = new Map<string, string>();
  const byPrimary = new Map<string, string>();
  for (const e of entries) {
    if (e.plaid_detailed_category) {
      byDetailed.set(e.plaid_detailed_category, e.category_id);
    } else {
      byPrimary.set(e.plaid_primary_category, e.category_id);
    }
  }
  return (pfc) => {
    if (!pfc) return otherCategoryId;
    return byDetailed.get(pfc.detailed) ?? byPrimary.get(pfc.primary) ?? otherCategoryId;
  };
}

// ---------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------

/**
 * Converts one Plaid transaction into a row for public.transactions.
 * Returns null if the transaction belongs to an account we don't have
 * (so the caller can skip it instead of failing the whole sync).
 */
export function toTransactionRow(
  txn: PlaidTransaction,
  ctx: {
    userId: string;
    accountIdByPlaidId: Map<string, string>;
    resolveCategory: (pfc?: PlaidPersonalFinanceCategory | null) => string;
  },
): TransactionRow | null {
  const accountId = ctx.accountIdByPlaidId.get(txn.account_id);
  if (!accountId) return null;

  const merchant = txn.merchant_name?.trim() || null;
  const description = txn.name?.trim() || merchant || 'Unknown transaction';

  return {
    user_id: ctx.userId,
    account_id: accountId,
    source: 'plaid',
    plaid_transaction_id: txn.transaction_id,
    pending_transaction_id: txn.pending_transaction_id ?? null,
    amount: toMoneyMateAmount(txn.amount),
    currency: txn.iso_currency_code ?? 'USD',
    transaction_date: txn.date,
    authorized_date: txn.authorized_date ?? null,
    name: description,
    merchant_name: merchant,
    payment_channel: txn.payment_channel ?? null,
    plaid_primary_category: txn.personal_finance_category?.primary ?? null,
    plaid_detailed_category: txn.personal_finance_category?.detailed ?? null,
    category_id: ctx.resolveCategory(txn.personal_finance_category),
    is_pending: txn.pending,
  };
}

// ---------------------------------------------------------------------
// Sync planning
// ---------------------------------------------------------------------

export interface SyncPlan {
  /** Latest version of every transaction to insert or update. */
  upserts: PlaidTransaction[];
  /** Plaid transaction ids to delete. */
  removedIds: string[];
  /** Save this as plaid_items.transactions_cursor once the writes succeed. */
  nextCursor: string;
  counts: { added: number; modified: number; removed: number };
}

/**
 * Combines every page of one /transactions/sync run into a single plan.
 * Later pages win, so a transaction that is added and then modified
 * in the same run is written once, in its final form.
 *
 * Pending -> posted: Plaid removes the pending id and adds the posted
 * transaction (whose pending_transaction_id points back), so this plan
 * deletes the pending row and inserts the posted one. No duplicates.
 */
/**
 * Drops added/modified transactions whose Plaid account_id is not in
 * keepPlaidAccountIds. Removals are kept as they are (they carry no
 * account id, and deleting a row we never saved does nothing).
 */
export function filterSyncPages<P extends PlaidSyncPage>(pages: P[], keepPlaidAccountIds: ReadonlySet<string>): P[] {
  const keep = (t: PlaidTransaction) => keepPlaidAccountIds.has(t.account_id);
  return pages.map((p) => ({ ...p, added: p.added.filter(keep), modified: p.modified.filter(keep) }));
}

export function planSync(pages: PlaidSyncPage[]): SyncPlan {
  if (pages.length === 0) throw new Error('planSync needs at least one page');

  const latest = new Map<string, PlaidTransaction>();
  const removed = new Set<string>();
  const counts = { added: 0, modified: 0, removed: 0 };

  for (const page of pages) {
    for (const txn of [...page.added, ...page.modified]) {
      latest.set(txn.transaction_id, txn);
      removed.delete(txn.transaction_id);
    }
    for (const r of page.removed) {
      latest.delete(r.transaction_id);
      removed.add(r.transaction_id);
    }
    counts.added += page.added.length;
    counts.modified += page.modified.length;
    counts.removed += page.removed.length;
  }

  return {
    upserts: [...latest.values()],
    removedIds: [...removed],
    nextCursor: pages[pages.length - 1]?.next_cursor ?? '',
    counts,
  };
}
