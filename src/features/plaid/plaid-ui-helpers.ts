// MoneyMate – Feature 3: small, tested helpers for the bank screens.
// No React and no Supabase here, so they can be tested in Node.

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

export type Tone = 'success' | 'info' | 'warning' | 'error';

export interface StatusMessage {
  tone: Tone;
  text: string;
}

/** One plain-English line for the result of "Sync now". Worst news first. */
export function summarizeSync(items: ItemSyncResult[]): StatusMessage {
  if (items.length === 0) return { tone: 'info', text: 'No bank connected yet.' };

  const failed = items.find((i) => i.status === 'error');
  if (failed) {
    return { tone: 'error', text: failed.message ?? "We couldn't update your transactions. Please try again." };
  }
  if (items.some((i) => i.status === 'login_required')) {
    return { tone: 'warning', text: 'Your bank needs you to log in again.' };
  }
  if (items.some((i) => i.status === 'still_fetching')) {
    return { tone: 'info', text: 'Your bank is still sending transactions. Tap Sync now again in a minute.' };
  }

  const added = items.reduce((sum, i) => sum + i.added, 0);
  if (added === 0) return { tone: 'success', text: "You're up to date." };
  return { tone: 'success', text: `Added ${added} new transaction${added === 1 ? '' : 's'}.` };
}

/** "Just now", "5 min ago", "2 hours ago", "Dec 3". */
export function formatLastSynced(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'Never';
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return 'Never';

  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** The most recent last_synced_at across all connected banks. */
export function latestSyncTime(connections: Array<{ last_synced_at: string | null }>): string | null {
  let latest: string | null = null;
  for (const c of connections) {
    if (c.last_synced_at && (!latest || new Date(c.last_synced_at) > new Date(latest))) latest = c.last_synced_at;
  }
  return latest;
}

/**
 * Turns whatever an Edge Function call failed with into a message the
 * user can read. Our functions reply { "error": "<friendly text>" }.
 */
export function friendlyErrorText(body: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (body && typeof body === 'object' && 'error' in body) {
    const text = (body as { error: unknown }).error;
    if (typeof text === 'string' && text.trim()) return text;
  }
  return fallback;
}

/** "Plaid Checking ••0000" */
export function accountLabel(account: { name: string; mask: string | null }): string {
  return account.mask ? `${account.name} ••${account.mask}` : account.name;
}
