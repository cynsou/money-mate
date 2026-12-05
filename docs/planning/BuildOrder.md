# Build Order

Follow this sequence to guarantee a working, demo-ready hackathon MVP before adding polish.

## Phase 1: Foundation & Mock Data
- [x] Agree on frontend/backend framework and install dependencies in `package.json`.
- [x] Create realistic college-student mock data (balance, rent, phone bill, coffee/food transactions).
- [x] Implement the **Safe to Spend** calculation (`Balance - Upcoming Bills - Recurring`).

## Phase 2: Core MVP (Must-Haves)
- [x] **One Big "Safe to Spend" Number** dashboard screen (with Green / Yellow / Red risk states).
- [x] **Simple AI Money Friend** chat box connected to the AI API with account context (+ Browser Voice Assistant).
- [x] **"Watch Out!" Warnings** for low balance and upcoming bills.
- [x] **Automatic Bank Connection & Sorting** (Sandbox Test Bank Sync + auto-categorization).
- [x] **Instant Auto-Budget** (50/30/20 starter plan).

## Phase 3: Should-Haves (If Time Permits)
- [x] Sneaky Subscription & Weird Spending Spotter.
- [x] Mini Savings Goals with Visual Progress bar (+ interactive goal contributions).
- [x] 10-Second Weekly AI Recap.
- [x] 14-Day Money Forecast Calendar (Paydays, Bills, and Overdraft/Low-Balance Risk Days).
- [ ] Roommate & Friend Bill Splitting (Post-hackathon roadmap).

## Phase 4: Demo Polish
- [ ] Capture screenshots in `docs/screenshots/`.
- [ ] Run full end-to-end demo rehearsal.
