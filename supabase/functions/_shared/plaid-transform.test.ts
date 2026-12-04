// Tests for plaid-transform.ts.
// Run from the feature3-plaid folder:  node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryResolver,
  mapAccountType,
  planSync,
  safeMask,
  toAccountRow,
  toMoneyMateAmount,
  toTransactionRow,
  type CategoryMapEntry,
  type PlaidSyncPage,
  type PlaidTransaction,
} from './plaid-transform.ts';

// A slice of the seed mapping in mm_schema_v1.sql (ids stand in for uuids).
const MAP: CategoryMapEntry[] = [
  { plaid_primary_category: 'INCOME', plaid_detailed_category: null, category_id: 'income' },
  { plaid_primary_category: 'FOOD_AND_DRINK', plaid_detailed_category: null, category_id: 'eating_out' },
  { plaid_primary_category: 'FOOD_AND_DRINK', plaid_detailed_category: 'FOOD_AND_DRINK_GROCERIES', category_id: 'groceries' },
  { plaid_primary_category: 'LOAN_PAYMENTS', plaid_detailed_category: null, category_id: 'debt_payments' },
  { plaid_primary_category: 'LOAN_PAYMENTS', plaid_detailed_category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT', category_id: 'transfers' },
  { plaid_primary_category: 'RENT_AND_UTILITIES', plaid_detailed_category: null, category_id: 'bills_utilities' },
  { plaid_primary_category: 'RENT_AND_UTILITIES', plaid_detailed_category: 'RENT_AND_UTILITIES_RENT', category_id: 'rent_housing' },
];
const resolveCategory = buildCategoryResolver(MAP, 'other');

const ctx = {
  userId: 'user-1',
  accountIdByPlaidId: new Map([['plaid-acc-checking', 'acc-uuid-1']]),
  resolveCategory,
};

function txn(overrides: Partial<PlaidTransaction> = {}): PlaidTransaction {
  return {
    transaction_id: 'txn-1',
    account_id: 'plaid-acc-checking',
    amount: 12.5,
    iso_currency_code: 'USD',
    date: '2026-12-03',
    name: 'CHIPOTLE 1234',
    merchant_name: 'Chipotle',
    payment_channel: 'in store',
    pending: false,
    personal_finance_category: { primary: 'FOOD_AND_DRINK', detailed: 'FOOD_AND_DRINK_FAST_FOOD' },
    ...overrides,
  };
}

function page(p: Partial<PlaidSyncPage>): PlaidSyncPage {
  return { added: [], modified: [], removed: [], next_cursor: 'c', has_more: false, ...p };
}

// --- Money ------------------------------------------------------------

test('sign flip: Plaid money out becomes negative, money in becomes positive', () => {
  assert.equal(toMoneyMateAmount(12.5), -12.5);
  assert.equal(toMoneyMateAmount(-2100), 2100);
});

test('sign flip: zero stays plain 0, not -0', () => {
  assert.ok(Object.is(toMoneyMateAmount(0), 0));
});

test('amounts are rounded to whole cents', () => {
  assert.equal(toMoneyMateAmount(0.1 + 0.2), -0.3);
  assert.equal(toMoneyMateAmount(15.499999999), -15.5);
});

test('rejects amounts that are not numbers', () => {
  assert.throws(() => toMoneyMateAmount(Number.NaN));
});

// --- Accounts ---------------------------------------------------------

test('account types map to the schema enum', () => {
  assert.equal(mapAccountType('depository', 'checking'), 'checking');
  assert.equal(mapAccountType('depository', 'savings'), 'savings');
  assert.equal(mapAccountType('credit', 'credit card'), 'credit_card');
  assert.equal(mapAccountType('loan', 'student'), 'loan');
  assert.equal(mapAccountType('investment', '401k'), 'other');
  assert.equal(mapAccountType('depository', 'money market'), 'other');
});

test('only the last 4 digits of an account number are kept', () => {
  assert.equal(safeMask('0000'), '0000');
  assert.equal(safeMask('123456789'), '6789');
  assert.equal(safeMask(null), null);
});

test('account row carries balances, mask and links', () => {
  const row = toAccountRow(
    {
      account_id: 'plaid-acc-checking',
      name: 'Plaid Checking',
      official_name: 'Plaid Gold Standard 0% Interest Checking',
      mask: '0000',
      type: 'depository',
      subtype: 'checking',
      balances: { current: 110, available: 100, limit: null, iso_currency_code: 'USD' },
    },
    { userId: 'user-1', plaidItemId: 'item-uuid', now: new Date('2026-12-04T12:00:00Z') },
  );
  assert.equal(row.type, 'checking');
  assert.equal(row.current_balance, 110);
  assert.equal(row.available_balance, 100);
  assert.equal(row.credit_limit, null);
  assert.equal(row.is_manual, false);
  assert.equal(row.plaid_item_id, 'item-uuid');
  assert.equal(row.balance_updated_at, '2026-12-04T12:00:00.000Z');
});

// --- Categories -------------------------------------------------------

test('category: detailed match wins over primary', () => {
  assert.equal(resolveCategory({ primary: 'FOOD_AND_DRINK', detailed: 'FOOD_AND_DRINK_GROCERIES' }), 'groceries');
  assert.equal(resolveCategory({ primary: 'RENT_AND_UTILITIES', detailed: 'RENT_AND_UTILITIES_RENT' }), 'rent_housing');
});

test('category: falls back to the primary match', () => {
  assert.equal(resolveCategory({ primary: 'FOOD_AND_DRINK', detailed: 'FOOD_AND_DRINK_COFFEE' }), 'eating_out');
});

test('category: credit card payments are transfers, so spending is not counted twice', () => {
  assert.equal(resolveCategory({ primary: 'LOAN_PAYMENTS', detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' }), 'transfers');
});

test('category: unknown or missing goes to Other', () => {
  assert.equal(resolveCategory({ primary: 'SOMETHING_NEW', detailed: 'SOMETHING_NEW_X' }), 'other');
  assert.equal(resolveCategory(null), 'other');
  assert.equal(resolveCategory(undefined), 'other');
});

// --- Transactions -----------------------------------------------------

test('purchase becomes a negative row with merchant and category', () => {
  const row = toTransactionRow(txn(), ctx);
  assert.ok(row);
  assert.equal(row.amount, -12.5);
  assert.equal(row.account_id, 'acc-uuid-1');
  assert.equal(row.merchant_name, 'Chipotle');
  assert.equal(row.name, 'CHIPOTLE 1234');
  assert.equal(row.category_id, 'eating_out');
  assert.equal(row.source, 'plaid');
  assert.equal(row.is_pending, false);
});

test('paycheck becomes a positive row in Income', () => {
  const row = toTransactionRow(
    txn({
      amount: -650,
      name: 'PAYROLL CAMPUS BOOKSTORE',
      merchant_name: null,
      personal_finance_category: { primary: 'INCOME', detailed: 'INCOME_WAGES' },
    }),
    ctx,
  );
  assert.ok(row);
  assert.equal(row.amount, 650);
  assert.equal(row.category_id, 'income');
  assert.equal(row.merchant_name, null);
});

test('missing description falls back to merchant, then a placeholder', () => {
  assert.equal(toTransactionRow(txn({ name: '  ' }), ctx)?.name, 'Chipotle');
  assert.equal(toTransactionRow(txn({ name: null, merchant_name: null }), ctx)?.name, 'Unknown transaction');
});

test('pending flag is kept (Decision 9: pending counts)', () => {
  assert.equal(toTransactionRow(txn({ pending: true }), ctx)?.is_pending, true);
});

test('row never includes user-owned columns, so re-syncs keep user edits', () => {
  const row = toTransactionRow(txn(), ctx)!;
  for (const key of ['user_category_id', 'notes', 'is_excluded', 'recurring_item_id']) {
    assert.ok(!(key in row), `${key} should not be in the row`);
  }
});

test('transaction for an unknown account is skipped, not crashed on', () => {
  assert.equal(toTransactionRow(txn({ account_id: 'some-other-account' }), ctx), null);
});

// --- Sync planning ----------------------------------------------------

test('sync: pages are combined and the last cursor is kept', () => {
  const plan = planSync([
    page({ added: [txn({ transaction_id: 'a' })], next_cursor: 'c1', has_more: true }),
    page({ added: [txn({ transaction_id: 'b' })], next_cursor: 'c2' }),
  ]);
  assert.deepEqual(plan.upserts.map((t) => t.transaction_id).sort(), ['a', 'b']);
  assert.equal(plan.nextCursor, 'c2');
  assert.deepEqual(plan.counts, { added: 2, modified: 0, removed: 0 });
});

test('sync: the same transaction twice is written once, in its latest form', () => {
  const plan = planSync([
    page({ added: [txn({ transaction_id: 'a', amount: 12 })], has_more: true }),
    page({ modified: [txn({ transaction_id: 'a', amount: 15 })] }),
  ]);
  assert.equal(plan.upserts.length, 1);
  assert.equal(plan.upserts[0].amount, 15);
});

test('sync: pending charge is replaced by the posted one', () => {
  const plan = planSync([
    page({
      added: [txn({ transaction_id: 'posted-1', pending_transaction_id: 'pending-1', amount: 15, pending: false })],
      removed: [{ transaction_id: 'pending-1' }],
    }),
  ]);
  assert.deepEqual(plan.removedIds, ['pending-1']);
  assert.equal(plan.upserts.length, 1);
  const row = toTransactionRow(plan.upserts[0], ctx)!;
  assert.equal(row.pending_transaction_id, 'pending-1');
  assert.equal(row.amount, -15);
});

test('sync: a removed transaction is not also upserted', () => {
  const plan = planSync([
    page({ added: [txn({ transaction_id: 'a' })], has_more: true }),
    page({ removed: [{ transaction_id: 'a' }] }),
  ]);
  assert.equal(plan.upserts.length, 0);
  assert.deepEqual(plan.removedIds, ['a']);
});

test('sync: empty run is fine and keeps the cursor', () => {
  const plan = planSync([page({ next_cursor: 'same' })]);
  assert.equal(plan.upserts.length, 0);
  assert.equal(plan.removedIds.length, 0);
  assert.equal(plan.nextCursor, 'same');
});

// --- Institutions, balances and dates --------------------------------

import { localDate, toBalanceHistoryRow, toInstitutionRow } from './plaid-transform.ts';

test('institution row: logo becomes a data URL, missing fields are null', () => {
  assert.deepEqual(toInstitutionRow({ institution_id: 'ins_1', name: 'First Platypus Bank', logo: 'iVBOR', url: 'https://x.test' }), {
    id: 'ins_1',
    name: 'First Platypus Bank',
    logo_url: 'data:image/png;base64,iVBOR',
    primary_color: null,
    website: 'https://x.test',
  });
  assert.equal(toInstitutionRow({ institution_id: 'ins_2', name: 'B' }).logo_url, null);
});

test('balance history row uses our account id and rounds cents', () => {
  const row = toBalanceHistoryRow(
    { account_id: 'pa', name: 'C', type: 'depository', subtype: 'checking', balances: { current: 100.456, available: null } },
    { userId: 'u', accountId: 'acc-uuid', asOfDate: '2026-12-04' },
  );
  assert.deepEqual(row, { user_id: 'u', account_id: 'acc-uuid', as_of_date: '2026-12-04', current_balance: 100.46, available_balance: null });
});

test('local date follows the user timezone, with a safe fallback', () => {
  const lateEvening = new Date('2026-12-05T02:00:00Z'); // 9 PM Dec 4 in New York
  assert.equal(localDate(lateEvening, 'America/New_York'), '2026-12-04');
  assert.equal(localDate(lateEvening, 'UTC'), '2026-12-05');
  assert.equal(localDate(lateEvening, 'Not/AZone'), '2026-12-04');
  assert.equal(localDate(lateEvening, null), '2026-12-04');
});

// --- Account filter (which accounts' transactions we import) ---------

import { filterSyncPages, importsTransactions } from './plaid-transform.ts';

test('account filter: checking, savings and credit cards only', () => {
  assert.equal(importsTransactions('checking'), true);
  assert.equal(importsTransactions('savings'), true);
  assert.equal(importsTransactions('credit_card'), true);
  assert.equal(importsTransactions('loan'), false);
  assert.equal(importsTransactions('other'), false);
});

test('account filter: drops added/modified from other accounts, keeps removals and cursor', () => {
  const t = (id: string, account_id: string) =>
    ({ transaction_id: id, account_id, amount: 1, date: '2026-12-01', pending: false }) as PlaidTransaction;
  const pages: PlaidSyncPage[] = [
    { added: [t('a', 'chk'), t('b', 'loan')], modified: [t('c', 'loan'), t('d', 'chk')], removed: [{ transaction_id: 'x' }], next_cursor: 'n', has_more: false },
  ];
  const [p] = filterSyncPages(pages, new Set(['chk']));
  assert.deepEqual(p.added.map((x) => x.transaction_id), ['a']);
  assert.deepEqual(p.modified.map((x) => x.transaction_id), ['d']);
  assert.deepEqual(p.removed, [{ transaction_id: 'x' }]);
  assert.equal(p.next_cursor, 'n');
  assert.equal(pages[0].added.length, 2, 'input not changed');
});
