# Testing Plan

## Core Scenarios to Verify

1. **Safe-to-Spend Accuracy**
   - Given a \$500 balance and a \$480 rent bill due tomorrow, Safe to Spend displays **\$20** (not \$500).
2. **Low-Balance "Watch Out!" Warning**
   - Alert triggers clearly when Safe to Spend drops below a configurable threshold (e.g., \$50).
3. **AI Money Friend Responses**
   - Asking *"Can I afford a \$25 pizza tonight?"* when Safe to Spend is \$20 warns the user clearly in plain, friendly English.
   - Asking *"Where did my money go this week?"* summarizes top spending buckets accurately.
4. **Bank Sync / Sandbox Fallback**
   - Plaid Sandbox connects cleanly, and demo/mock mode works reliably if offline or rate-limited.
5. **No Secrets Leaked**
   - Confirm `.env` is ignored by Git and no API keys appear in committed files.
