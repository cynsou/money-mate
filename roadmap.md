# Requested account and settings updates

- [x] Add an always-available Log out action for signed-in users.
- [x] Add show/hide controls to password fields.
- [x] Show password requirements and live strength on sign-up, reset, and change-password forms.
- [x] Add phone number, currency (USD default), and timezone to Profile settings.
- [x] Require an 18-or-older confirmation when creating an account.
- [x] Add a per-user safety-buffer setting, defaulting to $50; subtract it from Safe to Spend and use it for the Running low alert.
- [x] Allow balances on existing bank accounts to be updated.
- [x] Add Credit Card as a bank-account type.
- [x] Run focused tests and verify the main flows in the browser.

# Savings and Safe to Spend

- [x] Exclude savings balances from the shared dashboard and coach calculations.
- [x] Show savings accounts, balances, and an exclusion note on the right of the existing Safe to Spend card.
- [x] Verify calculations and the unchanged card size on desktop and mobile with saved accounts.

# Editable savings goals

- [x] Store private savings goals and preserve the two existing sample goals for existing users.
- [x] Add Savings Goals to Settings with add, edit, and delete controls.
- [x] Connect saved goals to the dashboard and coach.
- [x] Test persistence, existing goals, and deletion in the signed-in app.

# Profile account data controls
- [x] Add test-data controls and confirmed initialization below Profile.
- [x] Track test rows separately; preserve manual entries and profiles.
- [x] Persist bills/purchases so removal and initialization stay cleared across dashboard and coach.
- [x] Capitalize Bank Accounts; test signed-in add/remove/reset flows.

# Budget scenarios
- [x] Save multiple private budgets and link the existing test starter budget.
- [x] Add Budgets to Settings with add/edit/delete and a primary selection.
- [x] Feed the primary budget into the dashboard and coach; integrate test removal and initialization.
- [x] Test primary switching, deletion, persistence, and data controls.

# Transaction history and dates
- [x] Save fixed transaction and bill dates, preserving existing test data.
- [x] Add Transactions navigation and a history page defaulting to 30 days with all-time and custom date filters.
- [x] Display dates on recent purchases and due dates plus countdowns on upcoming bills.
- [x] Test date boundaries, filtering, navigation, pagination, and mobile layout.

# Remove account data controls
- [x] Delete the Account data card from Profile and its add/remove test data and initialize options.

# Publish and export
- [x] Publish the latest app to the live site.
- [ ] Upload the whole app source to cynsou/money-mate on branch moneymate-from-lovable. Blocked: the current connection authorizes dodell3511, which gets "Not Found" for cynsou/money-mate and sees no repositories under cynsou at all. Either dodell3511 needs write access as a collaborator on that repository, or the source goes to a repository dodell3511 can write. The full app source is already on GitHub at dodell3511/repo-to-creation-studio on branch David/1205-sync at commit 5481939, and the current source bundle is saved for a manual push.
