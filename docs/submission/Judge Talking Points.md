# MoneyMate — Judge Talking Points

## Why This Matters
- **Clear Target Audience:** Built specifically for college students and non-financial users who want to avoid overdrafts without spending hours budgeting.
- **Competitor-Informed Design:** Combines the best of **Intuit** (*Safe to Spend*), **Buddy** (*friendly, zero-homework UX*), and **Monarch** (*AI Q&A & weekly recaps*) while cutting enterprise bloat.

## Technical Highlights
- **AI-Native Team Workflow:** **Lovable** for rapid UI generation, **Antigravity** for full-stack agentic engineering, and **GitHub** as our single source of truth across 6 parallel feature branches.
- **End-to-End Modern Stack:** React / Next.js on Vercel, Supabase for Auth & Postgres, Plaid Sandbox for real-world banking flows, and OpenAI for contextual financial coaching.
- **Contextual AI (Not Generic Chat):** The AI Financial Coach grounds every answer in the user's live balance, upcoming bills, and categorized transactions.
- **Security First:** Environment variables isolated via `.env.example` / `.gitignore`, Plaid Sandbox for safe testing, and Supabase Auth.

## Likely Judge Questions
- **Q: How do you handle bank security?**  
  A: We never store raw bank credentials—authentication is delegated to Plaid, and we use Plaid Sandbox for hackathon testing.
- **Q: What makes this different from Mint, YNAB, or Monarch?**  
  A: Those apps overwhelm students with charts and manual setup. MoneyMate leads with one **Safe To Spend** number and plain-English AI answers.
- **Q: What's next after the hackathon?**  
  A: Roommate bill splitting, sneaky subscription detection, and a mobile home-screen widget for the Safe To Spend number.
