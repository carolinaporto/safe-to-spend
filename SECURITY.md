# Security

A personal-finance app for a few invited people. The whole threat model is:
**nobody but the person whose numbers they are should ever see them** —
not strangers, and not the other users.

## What protects the data

| Layer | Where |
|---|---|
| Email + password login — bcrypt hashes in `users`, no password stored; unknown emails cost the same as wrong passwords | `backend/security.py`, `backend/routers/auth.py` |
| Per-user isolation — every ledger row has a `user_id`; the session adds it to every query and checks every write and foreign key; another user's id answers 404 | `backend/tenancy.py`, `tests/test_isolation.py` |
| Every `/api/*` data route requires a valid JWT; cron routes require `CRON_SECRET` | router `dependencies=[...]` |
| JWT: HS256, 48 h lifetime, `iss` / `aud` / `ver` all verified; bump `TOKEN_VERSION` to revoke every token | `backend/security.py` |
| Login brute-force throttle — per-IP and per-email lockout (same answer for unknown emails) + a global circuit breaker, DB-backed; the current-password check on a password change counts as a login attempt | `backend/services/login_throttle.py` |
| Invite-only sign-up: an admin creates a single-use, expiring (7 days default, 30 max) invite link, optionally locked to an email. Admin-issued password-reset links: single use, 24 h, newest one only. Only the SHA-256 of a link token is stored; a link is consumed by a conditional `UPDATE`, so two requests can't both use it. Failed link lookups are throttled per IP | `backend/services/account_links.py`, `backend/routers/access.py` |
| Admin routes answer 404 to anyone but an admin | `backend/deps.py` (`require_admin`), `backend/routers/admin.py` |
| Password change and "sign out everywhere" bump the user's `token_version`, killing every token she holds (a password change hands the current device a fresh one) | `backend/routers/access.py` |
| Strict security headers + locked-down CSP on the API | `backend/http_security.py` |
| `Cache-Control: no-store` on every API response — financial payloads never hit a shared or on-disk cache | `backend/http_security.py` |
| Request-body size cap (1 MiB; 12 MiB for imports) | `backend/http_security.py` |
| Coarse in-memory per-IP rate limit on the API | `backend/http_security.py` |
| CSP + security headers on the static frontend | `vercel.json` → `headers` |
| No interactive API docs / OpenAPI schema published | `backend/main.py` |
| CORS restricted to the configured origin + localhost, nothing else | `backend/config.py` |
| Secrets never logged (redaction filter); request bodies and amounts never logged | `backend/logging_config.py` |
| No raw SQL / string-built queries; no `dangerouslySetInnerHTML` / `eval` in the frontend | — |
| `pip-audit` + `npm audit` run in CI | `.github/workflows/ci.yml` |

## Deployment checklist

Set these on the Vercel project (Environment Variables):

- [ ] `APP_PASSWORD_HASH` — hash of a **long, unique** passphrase. Not reused anywhere.
- [ ] `JWT_SECRET` — ≥ 32 chars, from `secrets.token_urlsafe(32)`. **Different** from the dev value.
- [ ] `CRON_SECRET` — same generator, its own value.
- [ ] `TRUST_PROXY_HEADERS=true` (Vercel is the trusted proxy).
- [ ] `RATE_LIMIT_ENABLED=true`.
- [ ] `CORS_ORIGINS` — exactly the deployed frontend URL.
- [ ] `VITE_API_BASE_URL` — **empty** (same-origin `/api`).
- [ ] `DEMO_MODE` unset / `false`.
- [ ] Neon: restrict database access, rotate the connection string if it was ever pasted somewhere shared.
- [ ] Enable Vercel's platform attack protection / firewall if available on the plan — it's the outer DDoS layer the in-app rate limiter can't be.

## If something leaks

- **JWT possibly stolen** (shared device, XSS): change `TOKEN_VERSION` → redeploy. Every existing token is now rejected; you log in again.
- **`JWT_SECRET` leaked**: rotate it → redeploy (also invalidates all tokens).
- **A user's password leaked**: Admin → Users → *Reset link*, send it to her; using it sets a new password and signs her out everywhere. If she still has access, Account → *Change password* does the same. Account → *Sign out everywhere* ends every session without changing the password.
- **An invite link went to the wrong person**: Admin → Invites → *Revoke* (if it's still pending). If it was already used, the admin list shows who signed up with it.
- **`DATABASE_URL` leaked**: rotate it in Neon immediately.

## Local data safety

`pytest` truncates every table. It is hard-wired to a database whose name ends
in `_test` (`conftest.py` rewrites `DATABASE_URL` and a fixture refuses
otherwise), so it can never touch your real `safe_to_spend`.

`backend.reset` and `backend.seed` **do** hit whatever `DATABASE_URL` points at.
They now refuse to run without `ALLOW_DESTRUCTIVE=1` **and** typing the target
database name. Take a dump first anyway: `scripts/db_backup.sh`.

## Known accepted risk

- Invite and reset tokens travel in the page URL (`/invite/<token>`,
  `/reset/<token>`), so they can land in browser history and Vercel's request
  logs. Accepted because they are single use and short-lived; the API takes
  them in the request body, never in its own URLs.
- The per-email lockout means someone who knows a user's email can keep her
  locked out of login by failing on purpose (10 failures / 20 min). A reset
  link from the admin lifts it.

- The JWT lives in `localStorage`, so a successful XSS could read it. Mitigated
  by the strict CSP (no third-party or inline scripts) and the short token
  lifetime. Moving to an httpOnly cookie + CSRF tokens is a possible future step.
