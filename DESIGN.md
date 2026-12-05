# MoneyMate Design System (`DESIGN.md`)

MoneyMate helps college students answer one question in five seconds: **"How much is actually safe to spend after upcoming bills?"** Every visual choice serves calm, readable ledger clarity—never generic AI SaaS decoration.

## 1. Visual Identity & Materials

- **Metaphor:** Campus pocket ledger — warm cream paper, crisp 1px rule lines, deep forest ink, and tabular figures.
- **Palette (`oklch` tokens in `src/styles.css`):**
  - `--background` / `--card`: Warm paper (`oklch(0.98 0.014 95)`) and clean white (`oklch(1 0 0)`) surfaces separated by crisp `--border` (`oklch(0.88 0.025 98)`).
  - `--foreground` / `--muted-foreground`: Deep forest ink (`oklch(0.20 0.04 150)`) and legible secondary ink (`oklch(0.41 0.035 150)`), maintaining >= 5.5:1 text contrast.
  - `--primary`: Forest ledger green (`oklch(0.36 0.09 155)`) — single primary brand & action color.
  - `--accent`: Warm ochre (`oklch(0.68 0.14 68)`) — reserved for spending-bar fills and subtle secondary highlights.
  - **Semantic Risk Tokens (solid & subtle pairs, zero gradients):**
    - Healthy (`>$100` safe): `--status-safe` / `--status-safe-subtle`
    - Caution (`$0–$100` safe): `--status-caution` / `--status-caution-subtle`
    - At Risk (`<$0` shortfall): `--status-risk` / `--status-risk-subtle`

## 2. Typography & Numbers

- **Display (`--font-display`):** `Bricolage Grotesque` — tightly tracked (`-0.02em`) for page titles and key dollar figures.
- **Body & Controls (`--font-sans`):** `DM Sans` — clean, open counters at 14px–16px for transactions, labels, and coach replies.
- **Figures:** Always apply `tabular-nums` to balances, bill amounts, dates, and percentages so columns align vertically.

## 3. Shape, Spacing & Hierarchy

- **Base Radius:** `--radius: 0.75rem` (12px). Cards use `rounded-2xl` (16px), inputs and buttons use `rounded-lg` (12px) or `rounded-xl` (16px). Avoid bubbly `2rem` pills on containers, decorative background circles, drop-shadow glow, or gradients.
- **Action Hierarchy:** One solid `bg-primary` action per view or form; secondary actions use quiet `border-border bg-card` or `bg-secondary` surfaces.
- **Copy Rules:** Specific action labels (`Check what's safe to spend`, `Save bill`, `Log purchase`, `Ask MoneyMate`, `Save display name`). No `Get started`, no generic `Submit`, no lorem ipsum, and no emojis used as UI icons.

## 4. Accessibility & States (`no-ui-slop` Checklist)

- **Touch Targets:** Every interactive control (nav links, checkboxes, delete buttons, quick-question chips, goal `+$10` buttons, mic/send buttons) meets a minimum `44px × 44px` (`min-h-11` / `size-11`) hit area.
- **Labelled Inputs:** Every form input and select has a visible `<label htmlFor="...">` (or explicit accessible label in single-field composers).
- **Keyboard Focus:** Never strip outlines without a visible replacement; `:focus-visible` renders a 2px `--ring` outline with offset across all interactive elements.
- **Complete States:** Every list and async flow implements empty/first-use guidance, loading feedback (`aria-live="polite"`), error messaging with an immediate recovery action, long-text truncation/wrapping, and overflow pagination when items grow.
