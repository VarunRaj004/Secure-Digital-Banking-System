export type Role = "customer" | "teller" | "admin";

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  role: Role;
}

export interface Account {
  id: string;
  ownerId: string;
  balanceCents: number;
  currency: string;
}

export interface Transaction {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
  createdAt: string;
}
