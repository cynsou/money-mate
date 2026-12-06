<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Money math (Safe to Spend, alerts, buckets, budget) lives in `src/lib/money.ts` as pure functions with tests in `src/test/money.test.ts`; why: one source the UI and AI coach both use.
- Balance comes from typed saved `bank_accounts` via `accountFor`, which excludes savings; saved `financial_entries` supply bills, purchases and income to the dashboard and coach, with empty data never restoring samples; why: account initialization stays cleared consistently.
- Account-data actions run atomically through owner-scoped, security-invoker `manage_account_data`; `is_test` marks samples and edits promote them to manual rows, while initialization requires confirmation and never writes profiles; why: test removal preserves manual data and resets cannot affect another user.
- Savings goals are owner-scoped saved rows, read through `savingsGoalsQuery` in Settings and the dashboard and passed into `accountFor` for coach context; preserve empty arrays instead of restoring sample goals; why: additions, edits, and deletions stay consistent across screens.
- Budget scenarios are owner-scoped saved rows; atomic `manage_budget` operations, owner locks, and a deferred constraint enforce exactly one primary whenever rows exist, with automatic replacement on deletion; the dashboard and coach use that primary, and test/reset actions include budgets; why: scenarios never accidentally change the active plan or restore cleared data.
- Signed-in pages live under `src/routes/_authenticated/` (dashboard, coach, settings); `/` is the public landing page and `/auth` the sign-in page; why: one auth gate.
- Bank accounts store only bank name, nickname, type, last 4 digits and balance, never full account numbers or credentials; why: safety.
- AI coach calls go through `src/lib/coach.server.ts` using the Lovable AI Gateway Responses stream, read to the end server-side; why: keeps prompts and keys on the server.
- Financial entry dates are fixed `entry_date` calendar dates; `src/lib/dates.ts` computes date ranges and countdowns in the profile timezone, while transaction history uses URL filters and 50-row database pagination; why: dates stay stable and all-time history is not silently truncated.
- AI coach calls go through `src/lib/coach.server.ts` using the Lovable AI Gateway Responses stream, read to the end server-side, with the `no-ui-slop` skill wired via `src/ai-coach/skills.ts`; why: keeps prompts, skills, and keys on the server.
- UI & copy must follow `.agents/skills/no-ui-slop/SKILL.md` and `DESIGN.md`: use semantic `oklch` tokens from `src/styles.css`, avoid decorative gradients/glow/blobs, avoid cookie-cutter icon-title-sentence card grids and emoji icons, label every input, maintain >= 4.5:1 contrast, visible keyboard focus, >= 44px touch targets, and design empty/loading/error-recovery states.
