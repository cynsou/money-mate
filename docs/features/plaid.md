# MoneyMate – Feature 3: Plaid & Transactions

Connects a test bank through Plaid Sandbox, imports accounts and transactions
into the tables from `mm_schema_v1.sql`, and keeps them up to date.

Folders follow a Supabase + React project layout.

## What's here

| Path | What it is |
|---|---|
| `supabase/migrations/002_plaid_token_functions.sql` | Lets server code store/read/delete Plaid tokens in the private table. **Team Lead review before running.** |
| `supabase/functions/plaid-create-link-token/` | Starts a connection: returns a short-lived token for Plaid's popup |
| `supabase/functions/plaid-exchange-token/` | Finishes a connection: saves the bank, accounts, balances and (privately) the token |
| `supabase/functions/plaid-sync/` | "Sync now": imports new, changed and removed transactions |
| `supabase/functions/_shared/` | Plaid client, Plaid → MoneyMate conversion, database access, helpers |
| `scripts/plaid-sandbox-check.ts` | Checks the code against real Plaid Sandbox: `npm run plaid:sandbox-check` (keys in `.env.local`) |
| `src/features/plaid/` | React: `BankConnectionPanel` ("Connect a bank" + "Sync now") and the `usePlaidConnection` hook |

## Status in this repo

Code only, not wired into the app yet. It targets the tables in the team schema
`mm_schema_v1.sql` (`plaid_items`, `accounts`, `transactions`, `sync_runs`,
`categories`, `plaid_category_map`, ...). The Lovable app on
`moneymate-from-lovable` currently has only `profiles` and `bank_accounts`, so
the team needs to pick one schema before this is deployed.

Still to do once the app is on `main`:

1. Install the Plaid popup library in the web app: `npm install react-plaid-link`.
2. Type-check `src/features/plaid/` against the app and fix anything it finds.
3. Rename the migration to match the repo's migration tool and numbering (Team Lead review).
4. Show the panel (Feature 1 decides where; Transactions page or Settings):
   ```tsx
   import { BankConnectionPanel } from '@/features/plaid';
   import { supabase } from '@/integrations/supabase/client';

   <BankConnectionPanel supabase={supabase} onTransactionsChanged={reloadTransactions} />
   ```

## Setup on Supabase (once)

1. `mm_schema_v1.sql` has been run (Feature 2).
2. Migration 002 has been run (after review).
3. Edge Function secrets: `PLAID_CLIENT_ID`, `PLAID_SECRET` (Sandbox), `PLAID_ENV=sandbox`.
4. Deploy:
   ```
   npx supabase functions deploy plaid-create-link-token
   npx supabase functions deploy plaid-exchange-token
   npx supabase functions deploy plaid-sync
   ```

## Tests

```
npm run test:plaid
```
Covers the conversion logic, the Plaid client and all three functions with a fake
Plaid and an in-memory database. Not covered until deployed: the real Supabase
calls (`_shared/db.ts`, `_shared/auth.ts`) and the React components.

## Try it (once deployed)

Sign in → **Connect a bank** → pick any bank in the Plaid window → log in with
`user_good` / `pass_good` → choose the accounts → the panel lists them and
fetches transactions. Tap **Sync now** again: the count doesn't change.

## Not built yet

- Disconnect a bank (`/item/remove`, delete token, mark item removed)
- Re-login for a bank marked "Needs you to log in again" (Plaid update mode)
- Credit card payment bills in `recurring_items` (schema open item 4)
- Plaid's recurring-transaction detection (agree with Feature 6 first)
- Applying the user's `categorization_rules` during sync
