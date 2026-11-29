import { sqlite } from "./database";
import { User } from "./types";

type UserRow = { id: string; email: string; password_hash: string; role: User["role"] };

function toUser(row: UserRow): User {
  return { id: row.id, email: row.email, passwordHash: row.password_hash, role: row.role };
}

export function createUser(user: User): void {
  sqlite
    .prepare(
      `INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, ?)`
    )
    .run(user.id, user.email, user.passwordHash, user.role);
}

export function findUserByEmail(email: string): User | undefined {
  const row = sqlite
    .prepare(`SELECT id, email, password_hash, role FROM users WHERE email = ?`)
    .get(email) as UserRow | undefined;
  return row && toUser(row);
}

export function findUserById(id: string): User | undefined {
  const row = sqlite
    .prepare(`SELECT id, email, password_hash, role FROM users WHERE id = ?`)
    .get(id) as UserRow | undefined;
  return row && toUser(row);
}

export function updateUserRole(id: string, role: User["role"]): void {
  sqlite.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(role, id);
}
