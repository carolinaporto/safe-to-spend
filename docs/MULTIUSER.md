# Multi-user — plan

Status: **M0 shipped; M1 shipped (PR #2); M2 account access built (branch
`feat/m2-convites`), 2026-12-16; M2 first-run setup in progress separately.** Supersedes the "single-user, never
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

Account access is **built** (branch `feat/m2-convites`, migration
`a7c3e5f9d2b1`): everything below except the first-run setup wizard, which
is built separately.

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
- Invite page: set password → account created → first-run setup:
  base currency, budget mode, first accounts and cards, default categories.
- Settings: change password, log out everywhere (bumps `token_version`).
- Forgotten password: the owner issues a fresh reset link from the admin
  screen (no email service).
- Rate limiting on login stays per IP, plus per email.

### Phase M3 — BRL and the monthly budget
- Per-user **base currency** (BRL or USD). Reports, budgets and the dashboard
  show the user's base currency; transactions in another currency convert at
  the day's ECB rate, as USD does today.
- **Budget mode** per user:
  - *Until a date* (today's behaviour): ceiling derived from what's available
    and the months left.
  - *Monthly*: the user sets how much she wants to spend per month; daily
    rate, daily allowance, traffic light and pace chart work from that.
- Open questions to settle before coding this phase (financial logic — not
  to be improvised):
  1. In monthly mode, is the ceiling a number she types, or income minus
     fixed bills minus a savings goal?
  2. Does unspent money roll over to next month?
  3. Do recurring bills (rent, subscriptions) still come off the top?
  4. Column naming: rename `*_usd` to `*_base`, or keep names and document
     that they hold the user's base currency.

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
