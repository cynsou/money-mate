# Team Ownership

| Member | Track | Branch | Core Responsibilities |
| --- | --- | --- | --- |
| **Member 1** | Frontend | `feature/frontend` | Lovable UI generation, React/Next.js UI integration, Safe-to-Spend dashboard, AI chat interface, Vercel deployment |
| **Member 2** | Auth + Database | `feature/auth` | Supabase setup, user authentication, database schema (users, accounts, transactions, bills, goals) |
| **Member 3** | Plaid + Transactions | `feature/plaid` | Plaid Sandbox link flow, transaction syncing, automatic transaction categorization |
| **Member 4** | Safe To Spend | `feature/safe-spend` | Safe-to-Spend calculation logic (`Balance - Upcoming Bills`), recurring bill detection |
| **Member 5** | AI Coach | `feature/ai-coach` | OpenAI integration, plain-English AI Financial Coach Q&A, Weekly Financial Recaps |
| **Member 6** | Alerts + Goals | `feature/alerts` | Low-balance & upcoming bill alerts/notifications, mini savings goals & visual progress |

## Core Workflow Principles

- **Lovable = UI generation tool** (never auto-sync directly to `main`).
- **GitHub = Source of truth** (`cynsou/money-mate`).
- **GitHub `main` = Protected Branch** (always clean and working; updated only via Pull Requests).
- **Feature Branches (`feature/*`) = Development Branches** (individual workspaces where teammates build and test features).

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

Every UI change is exported from Lovable to a teammate's local machine, committed to a `feature/*` branch, and merged into `main` through a GitHub Pull Request so backend/API work in Antigravity is never overwritten.
