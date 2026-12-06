import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accountLabel,
  formatLastSynced,
  friendlyErrorText,
  latestSyncTime,
  summarizeSync,
  type ItemSyncResult,
} from './plaid-ui-helpers.ts';

const item = (over: Partial<ItemSyncResult>): ItemSyncResult => ({
  plaid_item_id: 'i',
  status: 'synced',
  added: 0,
  modified: 0,
  removed: 0,
  last_synced_at: null,
  ...over,
});

test('summary: new transactions', () => {
  assert.deepEqual(summarizeSync([item({ added: 1 })]), { tone: 'success', text: 'Added 1 new transaction.' });
  assert.deepEqual(summarizeSync([item({ added: 3 }), item({ added: 2 })]), { tone: 'success', text: 'Added 5 new transactions.' });
});

test('summary: nothing new', () => {
  assert.equal(summarizeSync([item({})]).text, "You're up to date.");
});

test('summary: worst news wins', () => {
  assert.equal(summarizeSync([item({ added: 4 }), item({ status: 'still_fetching' })]).tone, 'info');
  assert.equal(summarizeSync([item({ status: 'still_fetching' }), item({ status: 'login_required' })]).tone, 'warning');
  const err = summarizeSync([item({ status: 'login_required' }), item({ status: 'error', message: 'Please reconnect.' })]);
  assert.deepEqual(err, { tone: 'error', text: 'Please reconnect.' });
});

test('summary: no banks', () => {
  assert.equal(summarizeSync([]).text, 'No bank connected yet.');
});

test('last synced: friendly times', () => {
  const now = new Date('2026-12-04T15:00:00Z');
  assert.equal(formatLastSynced(null, now), 'Never');
  assert.equal(formatLastSynced('garbage', now), 'Never');
  assert.equal(formatLastSynced('2026-12-04T14:59:30Z', now), 'Just now');
  assert.equal(formatLastSynced('2026-12-04T14:55:00Z', now), '5 min ago');
  assert.equal(formatLastSynced('2026-12-04T14:00:00Z', now), '1 hour ago');
  assert.equal(formatLastSynced('2026-12-04T10:00:00Z', now), '5 hours ago');
  assert.equal(formatLastSynced('2026-12-01T12:00:00Z', now), 'Dec 1');
});

test('latest sync time across banks', () => {
  assert.equal(latestSyncTime([]), null);
  assert.equal(
    latestSyncTime([{ last_synced_at: '2026-12-01T00:00:00Z' }, { last_synced_at: null }, { last_synced_at: '2026-12-03T00:00:00Z' }]),
    '2026-12-03T00:00:00Z',
  );
});

test('friendly error text from our function replies', () => {
  assert.equal(friendlyErrorText({ error: 'Please sign in again.' }), 'Please sign in again.');
  assert.equal(friendlyErrorText({ error: '' }), 'Something went wrong. Please try again.');
  assert.equal(friendlyErrorText(null, 'x'), 'x');
  assert.equal(friendlyErrorText('raw text', 'x'), 'x');
});

test('account label shows only the last 4', () => {
  assert.equal(accountLabel({ name: 'Plaid Checking', mask: '0000' }), 'Plaid Checking ••0000');
  assert.equal(accountLabel({ name: 'Cash', mask: null }), 'Cash');
});
