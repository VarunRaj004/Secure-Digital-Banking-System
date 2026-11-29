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

- **Accounts** — customers open accounts and view their own balances.
- **Transfers** — move money between any two accounts, atomically, with row
  locks that prevent a double-spend race under concurrent requests.
- **Withdrawals** — an account owner can withdraw their own funds (like an ATM).
- **Deposits** — staff-only (`teller`/`admin`); this is the only way money enters
  the system, by design.
- **Role-based access control** — `customer` / `teller` / `admin`, enforced
  server-side on every route, not just hidden in the UI.
- **Audit log** — every login, registration, deposit, withdrawal, transfer, and
  role change is recorded with who did it, to what, and when. Admin-only to read.
- **Rate limiting** — login/register attempts are capped per IP.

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
failed login, a role change).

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
| `GET /accounts` | any logged-in user | List your own accounts |
| `POST /accounts` | any logged-in user | Open a new account (starts at $0) |
| `POST /accounts/:id/deposit` | `teller`, `admin` | Credit any account |
| `POST /accounts/:id/withdraw` | the account's owner | Debit your own account |
| `POST /transfers` | the source account's owner | Move money to any account |
| `GET /transfers` | any logged-in user | Your accounts' transaction history |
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

## Known limitations

This section exists so gaps are documented, not discovered. See the project's
issue tracker / commit history for what's being actively worked on next.

- No deployment configuration yet beyond local Docker Compose for Postgres —
  the app itself isn't containerized or deployed anywhere.
- SQLite was the original storage; this repo has fully migrated to Postgres
  (see the migration commit), but if you're reading an old clone, check
  `backend/migrations/` for the current schema rather than trusting stale docs.
