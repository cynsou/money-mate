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

- **Lovable = UI generation tool:** Used to rapidly design and generate frontend screens and components, which flow into `feature/frontend`.
- **GitHub = Source of truth:** All teammates pull from and push to GitHub (`cynsou/money-mate`). Feature branches merge into `main` via Pull Requests so backend/API work in Antigravity and UI work from Lovable never overwrite each other.
