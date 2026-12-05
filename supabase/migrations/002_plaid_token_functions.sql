-- =====================================================================
-- Money-Mate - Migration 002: Plaid access token functions
-- Date: 2026-12-04   Owner: Feature 3 (Plaid & Transactions)
-- Needs: mm_schema_v1.sql (migration 001) already run.
--
-- WHY
--   mm_schema_v1.sql keeps Plaid access tokens in private.plaid_item_secrets,
--   which the API cannot reach (by design). Edge Functions talk to the
--   database through that same API, so they cannot reach it either.
--   These three small functions are the only way in. They run with the
--   owner's rights ("security definer") and only server code (the
--   service_role) may call them. Signed-in users and anonymous visitors
--   cannot, so the browser can never read a token.
--
-- HOW TO RUN
--   Team Lead review first (Decision 3). Then Supabase dashboard >
--   SQL Editor > paste this file > Run. Safe to run more than once.
-- =====================================================================

-- Save (or replace) the token for one bank login.
create or replace function public.store_plaid_access_token(p_plaid_item_id uuid, p_access_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.plaid_item_secrets (plaid_item_id, access_token)
  values (p_plaid_item_id, p_access_token)
  on conflict (plaid_item_id)
  do update set access_token = excluded.access_token, rotated_at = now();
$$;

-- Read the token, for syncing transactions.
create or replace function public.get_plaid_access_token(p_plaid_item_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.access_token
  from private.plaid_item_secrets s
  where s.plaid_item_id = p_plaid_item_id;
$$;

-- Delete the token when a bank is disconnected (Data Lifecycle:
-- "Item marked removed; the access token is deleted").
create or replace function public.delete_plaid_access_token(p_plaid_item_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.plaid_item_secrets s
  where s.plaid_item_id = p_plaid_item_id;
$$;

-- Lock all three down: server code only.
revoke execute on function public.store_plaid_access_token(uuid, text)  from public, anon, authenticated;
revoke execute on function public.get_plaid_access_token(uuid)          from public, anon, authenticated;
revoke execute on function public.delete_plaid_access_token(uuid)       from public, anon, authenticated;

grant execute on function public.store_plaid_access_token(uuid, text)   to service_role;
grant execute on function public.get_plaid_access_token(uuid)           to service_role;
grant execute on function public.delete_plaid_access_token(uuid)        to service_role;

-- Quick check after running (as a normal signed-in user this must fail
-- with "permission denied"):
--   select public.get_plaid_access_token(gen_random_uuid());
