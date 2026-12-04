# Architecture

## Tech Stack & Tooling
- **UI Generation:** Lovable (UI generation tool)
- **Source of Truth:** GitHub (`cynsou/money-mate` — single source of truth for branches, PRs & deployments)
- **Development & Integration:** Antigravity
- **Frontend & API:** React / Next.js (deployed on Vercel)
- **Auth & Database:** Supabase
- **Bank Sync:** Plaid Sandbox
- **AI Financial Coach:** OpenAI

## Development Pipeline

```text
Lovable
   ↓
Export code
   ↓
Local machine
   ↓
Feature branch
   ↓
GitHub PR
```

## High-Level System Overview

```text
[User Browser / Mobile Web]
        │
        ▼
[Next.js App (Vercel)]
  ├── Frontend UI (Member 1)
  │     ├── Safe-to-Spend Dashboard
  │     ├── AI Financial Coach Chat
  │     └── Alerts, Goals & Weekly Recaps
  │
  └── API Routes / Server Actions
        ├── Auth & DB (Member 2 — Supabase)
        ├── Plaid + Transactions (Member 3 — Plaid Sandbox)
        ├── Safe To Spend Engine (Member 4)
        ├── AI Coach & Recaps (Member 5 — OpenAI)
        └── Alerts & Savings Goals (Member 6)
```

## Data Flow (MVP)
1. User signs in via **Supabase Auth**.
2. User connects a test bank account via **Plaid Sandbox**; transactions are synced, categorized, and stored in **Supabase**.
3. **Safe To Spend** calculates available balance minus upcoming bills.
4. **Alerts & Goals** checks low-balance thresholds and updates savings goal progress.
5. **AI Financial Coach** (OpenAI) answers plain-English questions and generates weekly recaps using the user's summarized account context.
