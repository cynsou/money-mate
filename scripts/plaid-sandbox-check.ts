// =====================================================================
// MoneyMate – Feature 3: real Plaid Sandbox check (no Supabase needed)
//
// Creates a test bank connection directly in Plaid Sandbox, pulls the
// real accounts and transactions, runs them through our conversion code
// and reports anything that doesn't fit. Then disconnects again.
//
// Your keys are read from this terminal session only. Nothing is saved,
// and the keys and access token are never printed.
//
// Run from the feature3-plaid folder, after setting the keys yourself:
//   $env:PLAID_CLIENT_ID = "..."
//   $env:PLAID_SECRET    = "..."      (the SANDBOX secret)
//   node scripts/plaid-sandbox-check.ts                 (default test user)
//   node scripts/plaid-sandbox-check.ts --user user_transactions_dynamic
// =====================================================================
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createPlaidClient,
  PlaidApiError,
  plaidConfigFromEnv,
  type SyncTransactionsResponse,
} from '../supabase/functions/_shared/plaid-client.ts';
import {
  buildCategoryResolver,
  importsTransactions,
  mapAccountType,
  planSync,
  toAccountRow,
  toTransactionRow,
  type CategoryMapEntry,
  type PlaidTransaction,
} from '../supabase/functions/_shared/plaid-transform.ts';
import { fetchAllPages } from '../supabase/functions/plaid-sync/handler.ts';

const SANDBOX_BANK = 'ins_109508'; // First Platypus Bank, Plaid's standard test bank
const userArg = process.argv.indexOf('--user');
const testUser = userArg > -1 ? process.argv[userArg + 1] : 'user_good';

// --- Category map, read straight from the team's schema file ---------------

function loadSeedCategoryMap(): CategoryMapEntry[] {
  const sqlPath = join(import.meta.dirname, '..', '..', 'MoneyMate Database schema', 'mm_schema_v1.sql');
  const sql = readFileSync(sqlPath, 'utf8');
  const section = sql.slice(sql.indexOf('insert into public.plaid_category_map'));
  const entries: CategoryMapEntry[] = [];
  const re = /\('([A-Z_]+)',\s*(?:null|'([A-Z_]+)'),\s*'([a-z_]+)'\)/g;
  for (const m of section.matchAll(re)) {
    entries.push({ plaid_primary_category: m[1], plaid_detailed_category: m[2] ?? null, category_id: m[3] });
  }
  if (entries.length === 0) throw new Error(`No category mapping found in ${sqlPath}`);
  return entries;
}

const money = (n: number) => (n < 0 ? `-$${Math.abs(n).toFixed(2)}` : `$${n.toFixed(2)}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];

function checkShape(t: PlaidTransaction) {
  const id = t.transaction_id ?? '(no id)';
  if (typeof t.transaction_id !== 'string') problems.push(`${id}: transaction_id is not text`);
  if (typeof t.account_id !== 'string') problems.push(`${id}: account_id is not text`);
  if (typeof t.amount !== 'number' || !Number.isFinite(t.amount)) problems.push(`${id}: amount is not a number`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date ?? '')) problems.push(`${id}: date "${t.date}" is not YYYY-MM-DD`);
  if (typeof t.pending !== 'boolean') problems.push(`${id}: pending is not true/false`);
  if (!t.personal_finance_category) problems.push(`${id}: no personal_finance_category`);
}

async function main() {
  if (!process.env.PLAID_CLIENT_ID || !process.env.PLAID_SECRET) {
    throw new Error('No Plaid keys found. Fill in .env.local, then run:  node --env-file=.env.local scripts/plaid-sandbox-check.ts');
  }
  if (`${process.env.PLAID_CLIENT_ID}${process.env.PLAID_SECRET}`.includes('paste-your')) {
    throw new Error('.env.local still has the placeholder text. Replace it with your Sandbox keys and save the file.');
  }
  const config = plaidConfigFromEnv((n) => process.env[n]);
  if (config.env !== 'sandbox') throw new Error('This check only runs against Sandbox. Set PLAID_ENV=sandbox or leave it unset.');
  const plaid = createPlaidClient(config);

  console.log(`\n1. Creating a test connection (bank ${SANDBOX_BANK}, user ${testUser})…`);
  const created = await plaid.post<{ public_token: string }>('/sandbox/public_token/create', {
    institution_id: SANDBOX_BANK,
    initial_products: ['transactions'],
    options: { override_username: testUser, override_password: 'pass_good' },
  });
  const { access_token: accessToken, item_id } = await plaid.exchangePublicToken(created.public_token);
  console.log(`   ✓ Connected (item ${item_id.slice(0, 8)}…). Access token kept in memory only.`);

  try {
    // --- Accounts -------------------------------------------------------
    console.log('\n2. Accounts');
    const { accounts, institutionId } = await plaid.getAccounts(accessToken);
    const inst = institutionId ? await plaid.getInstitution(institutionId).catch(() => null) : null;
    console.log(`   Bank: ${inst?.name ?? '(unknown)'}  logo: ${inst?.logo ? 'yes' : 'no'}  colour: ${inst?.primary_color ?? 'none'}`);
    const accountIdByPlaidId = new Map<string, string>();
    const otherAccounts: string[] = [];
    for (const a of accounts) {
      const row = toAccountRow(a, { userId: 'check', plaidItemId: 'check' });
      accountIdByPlaidId.set(a.account_id, `acc-${a.account_id.slice(0, 6)}`);
      console.log(
        `   ${row.type.padEnd(11)} ${(row.name + ' ••' + (row.mask ?? '----')).padEnd(32)} ` +
          `current ${String(row.current_balance).padStart(8)}  available ${String(row.available_balance).padStart(8)}` +
          `   (Plaid: ${a.type}/${a.subtype})`,
      );
      if (mapAccountType(a.type, a.subtype) === 'other') otherAccounts.push(`${a.name} (${a.type}/${a.subtype})`);
    }

    if (otherAccounts.length > 0) {
      console.log(`   Note: stored as type "other" (fine: they never count toward Safe to Spend): ${otherAccounts.join(', ')}`);
    }

    // --- Transactions -----------------------------------------------------
    console.log('\n3. Transactions (Plaid may need a few seconds after connecting)');
    let fetched = await fetchAllPages(plaid.syncTransactions, accessToken, null);
    for (let i = 0; i < 10 && fetched.updateStatus === 'NOT_READY' && planSync(fetched.pages).upserts.length === 0; i++) {
      process.stdout.write('   …not ready yet, waiting 3s\n');
      await sleep(3000);
      fetched = await fetchAllPages(plaid.syncTransactions, accessToken, null);
    }
    let plan = planSync(fetched.pages);
    console.log(`   Pages: ${fetched.pages.length}   status: ${fetched.updateStatus ?? 'n/a'}   ` +
      `added ${plan.counts.added}, modified ${plan.counts.modified}, removed ${plan.counts.removed}`);
    console.log(`   Accounts included in sync response: ${fetched.accounts ? 'yes' : 'NO (would fall back to /accounts/get)'}`);

    // --- Demo month (only for the dynamic test user) -------------------------
    // Sandbox lets us add our own transactions (max 10) to user_transactions_dynamic.
    // This also tests a SECOND sync that starts from the saved cursor.
    if (testUser === 'user_transactions_dynamic') {
      console.log('\n3b. Adding a college-student demo month, then syncing again from the saved cursor');
      const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
      const demo: Array<[number, number, string]> = [
        // [days ago, Plaid amount (+ = money out), description]
        [13, -650, 'CAMPUS BOOKSTORE PAYROLL'],
        [12, 480, 'MAPLE STREET APARTMENTS RENT'],
        [11, 15.49, 'NETFLIX.COM'],
        [10, 10.99, 'SPOTIFY USA'],
        [9, 6.25, 'STARBUCKS STORE 1234'],
        [7, 18.4, 'UBER TRIP'],
        [6, 24.99, 'PLANET FITNESS'],
        [5, 12.5, 'CHIPOTLE 2231'],
        [3, 35.0, 'VERIZON WIRELESS'],
        [1, -650, 'CAMPUS BOOKSTORE PAYROLL'],
      ];
      try {
        await plaid.post('/sandbox/transactions/create', {
          access_token: accessToken,
          transactions: demo.map(([daysAgo, amount, description]) => ({
            amount,
            date_transacted: day(daysAgo),
            date_posted: day(daysAgo),
            description,
            iso_currency_code: 'USD',
          })),
        });
        console.log(`   ✓ Created ${demo.length} demo transactions`);
        await plaid.post('/transactions/refresh', { access_token: accessToken });
        console.log('   ✓ Asked Plaid to refresh');

        const extraPages: SyncTransactionsResponse[] = [];
        let cursor = plan.nextCursor;
        for (let i = 0; i < 15; i++) {
          await sleep(3000);
          const more = await fetchAllPages(plaid.syncTransactions, accessToken, cursor);
          extraPages.push(...more.pages);
          cursor = more.pages[more.pages.length - 1].next_cursor;
          const got = planSync(more.pages).counts;
          process.stdout.write(`   …sync from cursor: added ${got.added}, modified ${got.modified}, removed ${got.removed}\n`);
          if (planSync(extraPages).upserts.length >= demo.length) break;
        }
        plan = planSync([...fetched.pages, ...extraPages]);
        console.log(`   Second sync total: ${planSync(extraPages).counts.added} new transactions`);
        console.log(`   After both syncs: ${plan.upserts.length} unique transactions (no duplicates)`);
        const demoNames = new Set(demo.map(([, , d]) => d));
        const demoResolve = buildCategoryResolver(loadSeedCategoryMap(), 'other');
        for (const t of plan.upserts.filter((t) => demoNames.has(t.name ?? ''))) {
          const row = toTransactionRow(t, { userId: 'check', accountIdByPlaidId, resolveCategory: demoResolve });
          if (row) {
            console.log(
              `   demo: ${row.transaction_date} ${money(row.amount).padStart(9)}  ${row.category_id.padEnd(15)} ` +
                `${(row.merchant_name ?? '-').padEnd(18)} ${row.name}  [${t.personal_finance_category?.detailed ?? 'none'}]`,
            );
          }
        }
      } catch (e) {
        const code = e instanceof PlaidApiError ? `${e.errorCode}: ${e.message}` : (e as Error).message;
        console.log(`   ✕ Could not add demo transactions (${code})`);
      }
    }

    const map = loadSeedCategoryMap();
    const resolve = buildCategoryResolver(map, 'other');
    console.log(`   Category mapping loaded from mm_schema_v1.sql: ${map.length} rules`);

    const byCategory = new Map<string, { count: number; total: number }>();
    const unmapped = new Map<string, number>();
    let skipped = 0;
    let filteredOut = 0;
    const importable = new Set(
      accounts.filter((a) => importsTransactions(mapAccountType(a.type, a.subtype))).map((a) => a.account_id),
    );
    let pending = 0;
    let moneyIn = 0;
    let moneyOut = 0;
    const samples: string[] = [];

    for (const t of plan.upserts) {
      checkShape(t);
      if (!importable.has(t.account_id)) {
        filteredOut++; // loan/other account: balance kept, transactions not imported
        continue;
      }
      const row = toTransactionRow(t, { userId: 'check', accountIdByPlaidId, resolveCategory: resolve });
      if (!row) {
        skipped++;
        continue;
      }
      if (row.is_pending) pending++;
      if (row.amount > 0) moneyIn += row.amount;
      else moneyOut += row.amount;
      const c = byCategory.get(row.category_id) ?? { count: 0, total: 0 };
      c.count++;
      c.total += row.amount;
      byCategory.set(row.category_id, c);
      if (row.category_id === 'other') {
        const key = `${row.plaid_primary_category} / ${row.plaid_detailed_category}`;
        unmapped.set(key, (unmapped.get(key) ?? 0) + 1);
      }
      if (samples.length < 12) {
        samples.push(
          `   ${row.transaction_date}  ${money(row.amount).padStart(10)}  ${row.category_id.padEnd(15)} ` +
            `${(row.merchant_name ?? row.name).slice(0, 28).padEnd(28)} ${row.is_pending ? '(pending)' : ''}` +
            `   [Plaid ${t.amount > 0 ? '+' : ''}${t.amount}, ${t.personal_finance_category?.detailed ?? 'no category'}]`,
        );
      }
    }

    console.log('\n4. Sample converted rows (our sign: negative = money out)');
    for (const s of samples) console.log(s);

    console.log('\n5. Totals by MoneyMate category');
    for (const [cat, c] of [...byCategory].sort((a, b) => b[1].count - a[1].count)) {
      console.log(`   ${cat.padEnd(16)} ${String(c.count).padStart(4)} txns   ${money(Math.round(c.total * 100) / 100).padStart(12)}`);
    }
    console.log(`   Money in ${money(moneyIn)}, money out ${money(moneyOut)}, pending ${pending}, skipped (unknown account) ${skipped}, ` +
        `not imported (loan/other accounts) ${filteredOut}`);

    if (unmapped.size > 0) {
      console.log('\n6. Plaid categories that fell through to "Other" (consider adding to plaid_category_map)');
      for (const [k, n] of [...unmapped].sort((a, b) => b[1] - a[1])) console.log(`   ${String(n).padStart(4)}  ${k}`);
    } else {
      console.log('\n6. Every Plaid category matched a MoneyMate category.');
    }

    console.log('\n7. Shape problems');
    if (problems.length === 0) console.log('   ✓ None: real Sandbox data matches what our code expects.');
    else for (const p of problems.slice(0, 30)) console.log(`   ✕ ${p}`);
  } finally {
    await plaid.removeItem(accessToken).then(
      () => console.log('\n8. ✓ Test connection removed at Plaid.\n'),
      () => console.log('\n8. Could not remove the test connection (harmless in Sandbox).\n'),
    );
  }
}

main().catch((e) => {
  if (e instanceof PlaidApiError) {
    console.error(`\n✕ Plaid said: ${e.errorCode} (${e.errorType}). ${e.message}  request_id: ${e.requestId ?? 'n/a'}`);
    if (e.errorCode === 'INVALID_API_KEYS') console.error('  Check PLAID_CLIENT_ID and that PLAID_SECRET is the SANDBOX secret.');
  } else {
    console.error(`\n✕ ${(e as Error).message}`);
  }
  process.exit(1);
});
