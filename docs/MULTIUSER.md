# Multi-user — plan

Status: **M0, M1 (PR #2) and M2 account access (PR #3, migration
`a7c3e5f9d2b1`) shipped; M3 budget modes and the first-run setup built
(branch `feat/modos-de-orcamento`), 2026-12-16.** Supersedes the "single-user, never
multi-user" rule in `PLAN.md` §1/Phase 0 and `DEMO.md`.

## Why

The app is opening to two more people besides the owner (a friend and a
sister). They live in Brazil and spend in BRL, on a recurring monthly budget —
not an academic year abroad reported in USD. Each needs her own login, her own
accounts and cards, and must never see anyone else's data.

## Decisions taken

| Question | Decision |
|---|---|
| How do people sign up? | **Invite only.** The owner generates a single-use, expiring invite link per person. No open sign-up page. |
| Who are the new users? | Live in Brazil, spend in **BRL**, budget **month by month**. |
| FX rates | Stay global (ECB rates are not personal data). |
| Owner's existing data | Assigned to her user by migration; nothing is lost or re-entered. |

## Where we start

- 12 data tables with no owner column; `plan_config` is a single row with a
  fixed id.
- Auth is one bcrypt hash in an env var (`APP_PASSWORD_HASH`); JWT `sub` is
  the literal `"owner"`.
- ~85 queries across `backend/services`, `backend/routers` and the importers,
  none filtered by owner.
- Money is reported in USD everywhere (`*_usd` columns and fields).
- The runway assumes an end date (`academic_year_end`).

## Phases

Each phase ships on its own branch → PR → merge, and ends deployed and
working. Migrations follow `deploy-migrations`: the owner runs
`alembic upgrade head` on Neon **before** the code that needs it is merged.

### Phase M0 — Ship the dashboard redesign
PR #1. No migration.

### Phase M1 — Users and ownership (the foundation)
- `users` table: id, name, email (unique, login), password hash, is_admin,
  base_currency, created_at, token_version.
- `user_id` FK on every owned table: accounts, categories, transactions,
  transfers, people, expense_shares, budgets, recurring_rules, merchant_rules,
  import_batches, plan_config (becomes one row per user).
- Migration in two steps so production never breaks:
  1. add `users`, insert the owner (from the current hash; email set by her),
     add nullable `user_id` columns, backfill every row to the owner;
  2. after the code is live, set `NOT NULL` and per-user unique constraints
     (e.g. category names unique per user, not globally).
- Login by email + password; JWT `sub` = user id; a `current_user` dependency
  replaces `require_auth`.
- Every query scoped to the current user. Fetch-by-id of another user's row
  returns **404** (never 403, never the row).
- Tests: a second user in fixtures; for every router, user B cannot list,
  read, edit, delete, import into or settle against user A's data. Existing
  tests keep passing as user A.

### Phase M2 — Invites and onboarding

Account access is **shipped** (PR #3, migration `a7c3e5f9d2b1`). The
first-run setup wizard is part of M3 (`/welcome`, below).

- `/admin` (admins only; the API answers 404 to anyone else): users list,
  invites (create → copy the link once → see pending/used/expired/revoked →
  revoke), password-reset links (create from the users list, list, revoke).
- `/invite/:token`: name, email (fixed if the invite names one), password →
  account (never admin) created and signed in → `/`.
- `/reset/:token`: new password → every other session signed out → signed in.
- `/account`: change password (needs the current one), sign out everywhere.
- Invite and reset tables are admin/system tables, **not** `UserOwned`: they
  hold no ledger data and only reference `users`.
- Login throttle: per IP (5) **and** per email (10, known or not) in a
  20-minute window; bad invite/reset tokens are throttled per IP (10).

Original plan:

- Admin screen (owner only): create an invite (name + email), get a link,
  see pending/used invites, revoke.
- Invite page: set password → account created → sent to `/`, where the
  first-run setup built in M3 takes over (base currency, budget mode, first
  accounts and cards, default categories).
- Settings: change password, log out everywhere (bumps `token_version`).
- Forgotten password: the owner issues a fresh reset link from the admin
  screen (no email service).
- Rate limiting on login stays per IP, plus per email.

### Phase M3 — Budget modes and base currency
**Built on branch `feat/modos-de-orcamento` (2026-12-16).** Migration
`f3c9a7b1d2e4` (down: `a7c3e5f9d2b1`, M2), additive only.

**Base currency.** Per user, USD or BRL (`plan_config.base_currency`).
Transactions in any supported currency keep working: they convert into the
user's base currency at the day's ECB rate when written, as USD did before.
- *Column names:* no renames. Every `*_usd` column (and the `_usd` fields of
  the API) now means **"amount in the user's base currency"**. Documented in
  the models, `services/fx.py` and `PLAN.md` §3. A rename to `*_base` can come
  later as an expand/contract migration if it's worth it.
- *Changing it:* allowed while the user has no transactions or budgets
  (onboarding, a fresh start). After that it is **locked** with a clear
  message: each stored amount was converted on its own date, and re-pricing
  typed amounts (shares, budgets, the plan) at some other rate would silently
  change history.

**Budget mode** (`plan_config.mode`; NULL = not onboarded yet):
- **Pot** — "I have X to spend until date Y". Generalises the academic-year
  model. The pot is either the account balances (`pot_source = balances`,
  today's computation) or a stated amount (`pot_source = amount`) plus income
  explicitly *added to the pot* minus what's spent since the start date.
  Fixed costs are reserved off the top (dated committed costs, recurring
  bills). Home shows the allowance per day and per week and whether the pace
  is on track.
- **Monthly** — "I receive Z, W goes to fixed costs, Q to savings, G is
  left": G = Z − W − Q. Home shows G for the month, spent so far, what's left
  and the daily pace. Leftover at month end: the user chooses *rollover* (into
  next month's G) or *sweep* (to savings, restart from zero). Savings are
  real transfers into a savings/investment account (new account kind
  `investment`); the total saved is that account's balance over time.
  Each month's plan numbers are frozen in `budget_months` once it's over.

Answers to the open questions (from the owner):
1. Monthly ceiling = income − fixed costs − savings (not a typed number).
2. Leftover: the user's choice, rollover or sweep.
3. Fixed costs come off the top in both modes.
4. Keep the column names; they hold the base currency.

**Onboarding.** A signed-in user with no plan is sent to `/welcome`: base
currency → budget mode (both explained side by side, with an example) →
that mode's numbers → accounts and cards → Home. Settings → Plan edits all
of it and switches modes (each mode keeps its numbers). A new user with no
categories gets a starter set, including `fixed` ones (Rent, Utilities,
Subscriptions, Insurance).

**The owner's existing data.** The migration turns every existing plan into
a USD pot funded by the account balances — exactly the old computation — so
her dashboard doesn't move. `tests/test_owner_migration.py` seeds the
realistic data set, takes the schema back to `a7c3e5f9d2b1`, migrates
forward and checks every number against a frozen copy of the pre-M3 code.

**Deploy.** Run `alembic upgrade head` on Neon before merging (additive:
the code in production ignores the new columns; every new NOT NULL column has
a server default). No env vars needed.

Decisions taken while building (financial logic not covered above):
- Months are calendar months. The first month of a monthly plan counts in
  full, even when the plan starts mid-month (not prorated: what was spent
  before the start isn't recorded, so prorating would only be a guess). Home
  says so on that first month.
- Rollover carries a deficit too (overspending comes out of next month);
  sweep never carries a deficit and has nothing to move.
- Monthly "spent" excludes recurring-rule bills and categories of nature
  `fixed` (they're already in W), and includes setup purchases.
- In a stated-amount pot every expense since the start date counts
  (setup and bills included); others' shares are not mine.
- Savings and sweeps are one-tap actions on Home (they need a source
  account), recorded once per month (the month's row is locked while
  recording). Those transfers can't be edited in Transfers — editing rebuilds
  a transfer under a new id, which would lose the mark — only deleted, which
  lets the month be recorded again. Cross-currency moves convert at the
  day's rate.
- The Income screen is currency-neutral: all income in the base currency
  with what arrived in other currencies, money held in each other currency
  (≈ base today), conversions by currency pair and their FX cost. In a pot
  with a stated amount, each income there (and in Transactions) has an
  "Add to pot" toggle.
- Editing the plan changes the current month and later; past months keep the
  numbers they had.

### Phase M4 — Brazilian banks
- CSV/OFX import for the banks they use (likely Nubank and/or Itaú — to
  confirm). Same dedup and merchant rules as Chase/Amex/Wise.
- Credit cards with closing day and due day already exist (§4.6); check they
  fit Brazilian cards (installments — *parcelado* — are the likely gap).

## Not in scope

Open sign-up, shared households/joint accounts, live bank connections
(dropped 2026-09-06), mobile app.

## Privacy note

Each user only ever sees her own data in the app. The owner, as operator of
the database, technically has access to everything stored; the invitees
should know that.
