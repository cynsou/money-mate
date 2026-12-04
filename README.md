# MoneyMate

> **AI-powered financial coach for college students.**  
> Text your money. Skip the spreadsheets.

---

## Core Features

- **Plaid Sandbox Integration** — Connect bank accounts safely and sync balances & transactions.
- **Transaction Categorization** — Automatically sort purchases into simple buckets (Food, Rent, Fun, etc.).
- **Safe To Spend Calculation** — Subtract upcoming bills from your balance so you always know what is actually safe to spend.
- **AI Financial Coach** — Ask plain-English questions (*"Can I afford pizza tonight?"*) and get judgment-free answers.
- **Alerts & Notifications** — Proactive low-balance and upcoming bill warnings to prevent overdrafts.
- **Savings Goals** — Mini savings goals with visual progress tracking.
- **Weekly Financial Recaps** — Quick, plain-English weekly summaries.

---

## Tech Stack & Tooling

- **Lovable** (UI generation tool)
- **GitHub** (Single source of truth — code, branches & PRs)
- **Antigravity** (AI-assisted development & backend integration)
- **React / Next.js** (Frontend & API routes)
- **Supabase** (Authentication & PostgreSQL database)
- **Plaid Sandbox** (Bank connection & transactions)
- **OpenAI** (AI Financial Coach & recaps)
- **Vercel** (Deployment & hosting)

---

## Team Members

| Member | Focus Area |
| --- | --- |
| **Member 1** | Frontend |
| **Member 2** | Auth + Database (Supabase) |
| **Member 3** | Plaid + Transactions |
| **Member 4** | Safe To Spend |
| **Member 5** | AI Coach (OpenAI) |
| **Member 6** | Alerts + Goals |

See [docs/planning/TeamOwnership.md](docs/planning/TeamOwnership.md) for detailed responsibilities.

---

## Repository Structure

```text
MoneyMate/
├── docs/
│   ├── assignment/       # Assignment brief & rubric PDFs
│   ├── research/         # Competitor analysis & user needs
│   ├── planning/         # Architecture, team ownership, build order, testing plan
│   ├── screenshots/      # UI mockups, wireframes, and demo screenshots
│   └── submission/       # Hackathon demo script, feature list, judge talking points & deck
├── src/                  # Application source code
├── public/               # Static assets
├── .env.example          # Environment variable template (never commit .env)
├── .gitignore            # Git ignore rules
├── package.json          # Project metadata & scripts
└── README.md             # Project overview & setup guide
```

---

## Team Workflow Rules

- **Lovable = UI generation tool** (do **not** sync Lovable directly to `main`).
- **GitHub = Source of truth** (`https://github.com/cynsou/money-mate`).
- **GitHub `main` = Protected Branch** (locked from direct edits — changes only enter `main` via reviewed Pull Requests).
- **Feature Branches (`feature/*`) = Development Branches** (where each teammate actively writes, tests, and pushes code).

### UI-to-GitHub Pipeline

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

1. Generate or iterate on UI screens in **Lovable**.
2. **Export code** from Lovable to your **local machine** (integrate/refine in Antigravity).
3. Commit and push changes to your assigned **`feature/*` branch** (never directly to `main`).
4. Open a **GitHub PR** for team review and merge into `main`.

---

## Getting Started

1. **Clone the repository:**
   ```bash
   git clone https://github.com/cynsou/money-mate.git
   cd money-mate
   ```
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Supabase, Plaid Sandbox, and OpenAI keys. **Never commit `.env` or `.env.local`.**
4. **Run the dev server:**
   ```bash
   npm run dev
   ```
