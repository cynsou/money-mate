# n8n services — Member 6: Alerts + Savings goals

Workflow files: `n8n/M5 - Alerts.json` and `n8n/M6 - savings goals.json`.
Import into n8n via ⋯ → Import from File.

## Alerts — POST https://bcreative.app.n8n.cloud/webhook/alerts

**Send (JSON):**
{ "today": "2026-12-04", "balance": 585, "threshold": 50,
  "bills": [{ "name": "Phone bill", "amount": 85, "dueDate": "2026-12-08" }],
  "income": [{ "name": "Paycheck", "amount": 2100, "date": "2026-12-15" }] }

**Returns (JSON):**
{ "alerts": [{ "type": "bill_due | low_balance | overdraft", "date", "message" }],
  "projection": [{ "date", "balance" }], "lowestBalance", "lowestDate" }

- bill_due: bills due within 7 days ("Phone bill ($85) is due in 4 days (Dec 8).")
- overdraft / low_balance: first projected day the balance drops below $0 / the threshold
- `projection` (14 days) can drive a balance chart on the dashboard

**Suggested env variable:** `N8N_ALERTS_URL=https://bcreative.app.n8n.cloud/webhook/alerts`

## Savings goals — POST https://bcreative.app.n8n.cloud/webhook/goals

**Send (JSON):**
{ "today": "2026-12-04",
  "goals": [{ "name": "Emergency fund", "target": 1000, "saved": 250,
              "targetDate": "2027-06-01", "monthlyContribution": 100 }] }
(`monthlyContribution` is optional)

**Returns (JSON):**
{ "goals": [{ "name", "percent", "remaining", "neededPerMonth", "projectedFinish", "status", "message" }] }

- status: on_track | behind | no_plan | no_deadline | complete | overdue
- `percent` drives the progress bar; `message` is the card text, e.g.
  "Emergency fund: 25% there. You need $128/month to reach $1,000 by Jun 2027; at $100/month you'd get there in Aug 2027."

**Suggested env variable:** `N8N_GOALS_URL=https://bcreative.app.n8n.cloud/webhook/goals`

Call both from Next.js API routes (server side). No API keys are needed for these endpoints.

## For the frontend builder
- Copy `n8n/moneyMateServices.js` to `src/lib/` and call `getAlerts({ balance, bills, income })` and `getGoals({ goals })`.
  Each returns `{ ok, error, data }` and never throws, so show a friendly message when `ok` is false.
- It sends the user's **local** date as `today` automatically.
- Test data: `n8n/fixtures/maya-*.json`. Your screen should show exactly what's in the matching `*.expected.json`.
- Both services also return a `warnings` list (e.g. a bill skipped for a missing date). Bill and income amounts can be
  positive or negative (Plaid style); they're treated as sizes.
