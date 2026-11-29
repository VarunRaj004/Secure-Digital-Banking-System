export type Role = "customer" | "teller" | "admin";

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  role: Role;
  emailVerifiedAt: string | null;
}

export type Currency = "USD" | "EUR" | "GBP" | "JPY";

export interface Account {
  id: string;
  ownerId: string;
  balanceCents: number;
  currency: Currency;
  closedAt: string | null;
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

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
