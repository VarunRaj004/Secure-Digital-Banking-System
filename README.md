# Secure Digital Banking System

A full-stack demo banking system: account management, fund transfers, withdrawals,
deposits, role-based access control, and an audit trail — built with a focus on
correctness under concurrency, not just a happy-path demo.

## Why this exists

This is a portfolio project, not a production bank. Money movement, authentication,
and authorization are built to the standard a real financial system would need
(atomic transfers with row-level locking, hashed passwords, rate-limited auth,
an immutable audit log), while things a real bank would also need but that don't
teach anything new here (a live FX feed, a card network integration, regulatory
reporting) are either simplified or left out — called out explicitly where that's
the case, rather than quietly faked.

## Features

- **Accounts** — customers open accounts (in USD/EUR/GBP/JPY) and view their
  own balances, and can close an account once its balance is zero.
- **Transfers** — move money between any two accounts of the same currency,
  atomically, with row locks that prevent a double-spend race under
  concurrent requests. No fake FX conversion — a cross-currency transfer is
  rejected outright rather than silently using a made-up rate.
- **Withdrawals** — an account owner can withdraw their own funds (like an ATM).
- **Deposits** — staff-only (`teller`/`admin`); this is the only way money enters
  the system, by design.
- **Scheduled transfers** — one-time or recurring (daily/weekly/monthly),
  executed by a background poller; a failed one-time schedule deactivates
  with the reason recorded, a failed recurring one stays active and retries
  next cycle.
- **Statements** — a date-ranged JSON or PDF export of an account's
  transaction history.
- **Role-based access control** — `customer` / `teller` / `admin`, enforced
  server-side on every route, not just hidden in the UI.
- **Audit log** — every login, registration, deposit, withdrawal, transfer,
  role change, account closure, and password/email event is recorded with
  who did it, to what, and when. Admin-only to read, paginated.
- **Email verification and password reset** — token-based, with the actual
  email content logged locally in dev (see [Email](#email) below) rather than
  silently no-opping.
- **Rate limiting** — login/register attempts are capped per IP.
- **Idempotency keys** — retry-safe transfers, withdrawals, and deposits.

## Architecture

```
frontend/   React + TypeScript (Vite), talks to the backend over HTTP.
backend/    Express + TypeScript API, Postgres for storage.
```

**Backend stack:** Express, `pg` (no ORM — plain parameterized SQL, see
[backend/src/models](backend/src/models)), a hand-rolled SQL migration runner
(see [backend/migrations](backend/migrations)), `bcrypt` for password hashing,
`jsonwebtoken` for session tokens, `zod` for request validation, `vitest` +
`supertest` for tests.

**Frontend stack:** React, `react-router-dom`, a thin `fetch` wrapper
([frontend/src/api/client.ts](frontend/src/api/client.ts)) — no state
management library; the auth token lives in memory only (see
[Security notes](#security-notes)).

**Data model:** `users`, `accounts`, and a single `transactions` ledger table
with a `type` column (`deposit` / `withdrawal` / `transfer`) rather than three
separate tables — a deposit has no `from_account_id`, a withdrawal has no
`to_account_id`, a transfer has both. An `audit_log` table is append-only and
independent of the ledger, so it captures things that never touch money (a
failed login, a role change). `scheduled_transfers` holds recurring/one-time
transfer schedules; a poller in `backend/src/index.ts` checks for due ones
every 60 seconds.

### Email

No real email provider is wired up (there's no `RESEND_API_KEY` or similar in
this project). `backend/src/email/sender.ts` logs the full email — including
the actual verification/reset link — at `info` level instead of silently
no-opping, so running the app locally is enough to see and use the link.
Swapping in a real provider later means changing the body of one function;
nothing else in the app needs to know.

## Running it locally

**Prerequisites:** Node 22+, Docker (for Postgres).

```powershell
# 1. Start Postgres (creates both `banking` and `banking_test` databases)
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env    # edit JWT_SECRET, ADMIN_EMAIL/PASSWORD if you like
npm install
npm run dev             # runs pending migrations, then listens on :4000

# 3. Seed an admin (needed before anything staff-only works)
npm run seed:admin

# 4. Frontend, in a second terminal
cd frontend
npm install
npm run dev              # :5173
```

Open `http://localhost:5173`, register a customer account, and log in as the
seeded admin (from step 3) to deposit funds or promote a user to `teller`/`admin`
at `/admin`.

### Running the whole stack in Docker instead

No Node install needed on the host at all — `docker compose up -d --build`
builds and runs Postgres, the backend (migrations run automatically on
container start), and the frontend (served by nginx) together:

```powershell
docker compose up -d --build
# Postgres  -> localhost:5433
# Backend   -> localhost:4000
# Frontend  -> localhost:3000
```

Seed an admin by running the same script in a one-off container against the
same database. The production image only installs production dependencies,
so this runs the compiled script directly (`npm run seed:admin` needs `tsx`,
a dev-only dependency not present there) rather than through npm:

```powershell
docker compose run --rm -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD=adminpass123 backend node dist/scripts/seed-admin.js
```

This is meant for trying the full app as one unit, not for active development —
for that, the Node-based setup above with `npm run dev` (hot reload on both
sides) is faster to iterate in.

### Tests

```powershell
cd backend
npm test        # Vitest + Supertest against the real Express app and a
                 # real (test) Postgres database — no mocking of the DB.
```

```powershell
cd frontend
npm test         # Vitest + React Testing Library, jsdom. The API client
                 # is mocked at the network boundary; components, routing,
                 # and auth state are exercised for real.
npm run build    # typecheck + production build
npm run lint
```

### Continuous integration

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs the backend test
suite (against a Postgres service container) and the frontend build/lint on
every push and pull request.

## API reference

All endpoints are JSON in, JSON out. Protected routes expect
`Authorization: Bearer <token>` from `POST /auth/login`.

| Method & path | Who | Does |
|---|---|---|
| `POST /auth/register` | anyone | Create a `customer` account |
| `POST /auth/login` | anyone | Returns an access token; sets the refresh cookie |
| `POST /auth/refresh` | anyone with a valid refresh cookie | Returns a new access token; rotates the cookie |
| `POST /auth/logout` | anyone | Revokes the refresh token and clears the cookie |
| `POST /auth/verify-email` | anyone with a valid link token | Marks the account's email verified |
| `POST /auth/resend-verification` | any logged-in user | Re-sends the verification email (no-op if already verified) |
| `POST /auth/password-reset/request` | anyone | Always `204`; emails a reset link if the address is registered |
| `POST /auth/password-reset/confirm` | anyone with a valid link token | Sets a new password; revokes all existing sessions |
| `GET /accounts` | any logged-in user | List your own accounts |
| `POST /accounts` | any logged-in user | Open a new account in a chosen currency (starts at 0) |
| `POST /accounts/:id/close` | the account's owner | Close an account — only once its balance is 0 |
| `GET /accounts/:id/statement` | the account's owner | Date-ranged transaction history, as JSON or (`?format=pdf`) a PDF |
| `POST /accounts/:id/deposit` | `teller`, `admin` | Credit any account |
| `POST /accounts/:id/withdraw` | the account's owner | Debit your own account |
| `POST /transfers` | the source account's owner | Move money to another account of the same currency |
| `GET /transfers` | any logged-in user | Your accounts' transaction history |
| `POST /scheduled-transfers` | the source account's owner | Create a one-time or recurring transfer schedule |
| `GET /scheduled-transfers` | any logged-in user | List your own schedules |
| `POST /scheduled-transfers/:id/cancel` | the schedule's owner | Deactivate a schedule |
| `PATCH /users/:id/role` | `admin` | Promote/demote a user's role |
| `GET /audit` | `admin` | Read the full audit log |

`GET /transfers` and `GET /audit` are paginated: pass `?limit=&cursor=`
(the previous page's `nextCursor`), ordered newest first. This is keyset
pagination, not offset — stable even while new rows are being inserted
concurrently, which offset pagination isn't.

`POST /accounts/:id/deposit`, `POST /accounts/:id/withdraw`, and
`POST /transfers` accept an optional `Idempotency-Key` header. Send the
same key on a retry of the same logical action (e.g. after a network
timeout) and you get back the exact same response without the money
movement running twice. Reusing a key for a genuinely different request
returns `409`.

## Security notes

- **Passwords** are hashed with `bcrypt` (cost 12), never stored or logged in
  plaintext.
- **Session model: a short-lived (15-minute) access token in memory, plus a
  longer-lived (7-day) refresh token in an `httpOnly` cookie.** The access
  token is never written to `localStorage` — only kept in a React state
  variable — so it can't be read by an XSS payload that runs on the page.
  A page reload silently exchanges the refresh cookie for a new access
  token (`POST /auth/refresh`) instead of forcing a fresh login every time.
  The refresh token rotates on every use (old one is revoked, a new one
  issued), so a leaked refresh token that gets used once stops working for
  whoever had it next — including the legitimate user, who'd notice.
  **This narrows XSS risk, it doesn't eliminate it**: `httpOnly` stops an
  injected script from *reading* the refresh token, but the browser still
  attaches the cookie automatically to same-origin requests the script
  makes, so a live XSS payload on the page could still call `/auth/refresh`
  and make authenticated requests for as long as the page stays open. A
  production system would pair this with strict CSP, output encoding, and
  not trusting this alone.
- **Transfers and withdrawals lock the relevant account rows** (`SELECT ...
  FOR UPDATE`) for the duration of the transaction, and lock them in a fixed
  order (by id) to avoid a deadlock between two transfers moving money in
  opposite directions between the same two accounts at once. See
  [backend/src/models/transactions.repo.ts](backend/src/models/transactions.repo.ts).
- **Auth endpoints are rate-limited per IP** (`AUTH_RATE_LIMIT_MAX`, default
  10 per 15 minutes) — keyed by IP rather than by account, so an attacker
  can't lock a victim out of their own account by deliberately failing its
  login from elsewhere.
- **Login doesn't reveal whether an email exists** — a wrong password and an
  unknown email return the identical `401` response.

## Deployment

Both `backend/Dockerfile` and `frontend/Dockerfile` are production images,
verified by actually running them together with `docker compose up -d --build`
(not just confirmed to build) — see [Running it locally](#running-the-whole-stack-in-docker-instead).
Deploying for real means pointing the same two images at a real Postgres
instance and a real domain instead of `localhost`:

- **Backend**: any host that runs a Dockerfile against a Postgres database
  (Render, Railway, Fly.io, a plain VM) works — migrations run automatically
  on container start, there's no separate migration step to remember.
  Required environment variables: `DATABASE_URL`, `JWT_SECRET` (a long random
  value, not the dev default), `CORS_ORIGIN` (the real frontend origin),
  `NODE_ENV=production`, `FRONTEND_URL` (used to build email links). **Must
  be served over HTTPS** — the refresh-token cookie is marked `secure` in
  production (see `setRefreshCookie` in `backend/src/routes/auth.routes.ts`),
  so it's silently dropped by the browser over plain HTTP.
- **Frontend**: the nginx image serves static files, so any static host or
  container platform works. `VITE_API_URL` is baked in at **build** time
  (`docker build --build-arg VITE_API_URL=https://api.example.com`), not
  read at container start — Vite inlines `import.meta.env.VITE_*` into the
  built JS, so the backend's real URL has to be known before the image is
  built, not supplied when it's run.
- **Database**: the SQL files under `backend/migrations/` are applied
  automatically by the backend on startup; nothing manual to run against a
  fresh production database beyond having it reachable at `DATABASE_URL`.
- Seed the first admin the same way as the [Docker section](#running-the-whole-stack-in-docker-instead)
  above, against production's `DATABASE_URL`, before anything staff-only
  (deposits, role changes) can be used.

## Known limitations

This section exists so gaps are documented, not discovered. See the project's
issue tracker / commit history for what's being actively worked on next.

- **No real email provider wired up** — verification/reset emails are logged,
  not actually sent (see [Email](#email) above). Fine for trying the app
  locally; not fine for a real deployment with real users.
- **Not actually deployed anywhere** — the Docker images are built and
  verified locally, but there's no live URL; deploying them to a real host
  is still a manual step for whoever runs this.
- **No automated backups** for the Postgres data volume — `docker-compose.yml`
  persists it in a named volume (`banking-postgres-data`), which survives
  `docker compose down` but not `docker compose down -v` or a lost volume.
