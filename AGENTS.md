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
- Balance comes from the user's saved `bank_accounts` (sum) via `accountFor`; bills, purchases and goals are still sample data from `demoAccount`; why: no bank sync yet.
- Signed-in pages live under `src/routes/_authenticated/` (dashboard, coach, settings); `/` is the public landing page and `/auth` the sign-in page; why: one auth gate.
- Bank accounts store only bank name, nickname, type, last 4 digits and balance, never full account numbers or credentials; why: safety.
- AI coach calls go through `src/lib/coach.server.ts` using the Lovable AI Gateway Responses stream, read to the end server-side, with the `no-ui-slop` skill wired via `src/ai-coach/skills.ts`; why: keeps prompts, skills, and keys on the server.
- UI & copy must follow `.agents/skills/no-ui-slop/SKILL.md` and `DESIGN.md`: use semantic `oklch` tokens from `src/styles.css`, avoid decorative gradients/glow/blobs, avoid cookie-cutter icon-title-sentence card grids and emoji icons, label every input, maintain >= 4.5:1 contrast, visible keyboard focus, >= 44px touch targets, and design empty/loading/error-recovery states.
