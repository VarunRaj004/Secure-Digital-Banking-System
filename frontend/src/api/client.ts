const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    // Needed both to send the refresh-token cookie on /auth/refresh and
    // /auth/logout, and to let the browser store it from /auth/login's
    // Set-Cookie response in the first place — frontend and backend run
    // on different ports, so this is a cross-origin request either way.
    // The cookie itself is scoped to /auth, so this is a no-op on every
    // other call.
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ? JSON.stringify(body.error) : res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export interface Account {
  id: string;
  ownerId: string;
  balanceCents: number;
  currency: string;
}

export type TransactionType = "deposit" | "withdrawal" | "transfer";

export interface Transaction {
  id: string;
  type: TransactionType;
  fromAccountId: string | null;
  toAccountId: string | null;
  amountCents: number;
  actorId: string;
  createdAt: string;
}

export type Role = "customer" | "teller" | "admin";

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export const api = {
  register: (email: string, password: string) =>
    request<{ id: string; email: string; role: string }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  // Returns null rather than throwing on failure (no refresh cookie, or
  // an expired/revoked one) — that's the expected, ordinary case for a
  // first-ever visit, not an error worth surfacing to the caller.
  refresh: async (): Promise<string | null> => {
    try {
      const { token } = await request<{ token: string }>("/auth/refresh", { method: "POST" });
      return token;
    } catch {
      return null;
    }
  },

  logout: () => request<void>("/auth/logout", { method: "POST" }),

  listAccounts: (token: string) => request<Account[]>("/accounts", {}, token),

  createAccount: (token: string) =>
    request<Account>("/accounts", { method: "POST" }, token),

  // A fresh key per call (the caller generates it once per user action,
  // e.g. once per button click) means a retried network failure replays
  // the same operation instead of risking a double withdrawal/transfer.
  deposit: (token: string, accountId: string, amountCents: number, idempotencyKey: string) =>
    request<Account>(
      `/accounts/${accountId}/deposit`,
      { method: "POST", body: JSON.stringify({ amountCents }), headers: { "Idempotency-Key": idempotencyKey } },
      token
    ),

  withdraw: (token: string, accountId: string, amountCents: number, idempotencyKey: string) =>
    request<Transaction>(
      `/accounts/${accountId}/withdraw`,
      { method: "POST", body: JSON.stringify({ amountCents }), headers: { "Idempotency-Key": idempotencyKey } },
      token
    ),

  transfer: (
    token: string,
    fromAccountId: string,
    toAccountId: string,
    amountCents: number,
    idempotencyKey: string
  ) =>
    request<Transaction>(
      "/transfers",
      {
        method: "POST",
        body: JSON.stringify({ fromAccountId, toAccountId, amountCents }),
        headers: { "Idempotency-Key": idempotencyKey },
      },
      token
    ),

  listTransfers: (token: string, cursor?: string) =>
    request<Page<Transaction>>(`/transfers${cursor ? `?cursor=${cursor}` : ""}`, {}, token),

  promoteUser: (token: string, userId: string, role: Role) =>
    request<{ id: string; email: string; role: Role }>(
      `/users/${userId}/role`,
      { method: "PATCH", body: JSON.stringify({ role }) },
      token
    ),

  listAuditLog: (token: string, cursor?: string) =>
    request<Page<AuditEntry>>(`/audit${cursor ? `?cursor=${cursor}` : ""}`, {}, token),
};
