# n8n services — Alerts (Member 6: Alerts + Goals)

Workflow file: `M5 - Alerts.json` (repo root) — import into n8n via ⋯ → Import from File.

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
Call it from a Next.js API route (server side). No API keys are needed for this endpoint.

## Planned
- Savings goals progress
