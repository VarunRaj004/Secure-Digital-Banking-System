import { getPool } from "../db/pool";
import { User } from "./types";

type UserRow = { id: string; email: string; password_hash: string; role: User["role"] };

function toUser(row: UserRow): User {
  return { id: row.id, email: row.email, passwordHash: row.password_hash, role: row.role };
}

export async function createUser(user: User): Promise<void> {
  await getPool().query(
    `INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, $3, $4)`,
    [user.id, user.email, user.passwordHash, user.role]
  );
}

export async function findUserByEmail(email: string): Promise<User | undefined> {
  const { rows } = await getPool().query<UserRow>(
    `SELECT id, email, password_hash, role FROM users WHERE email = $1`,
    [email]
  );
  return rows[0] && toUser(rows[0]);
}

export async function findUserById(id: string): Promise<User | undefined> {
  const { rows } = await getPool().query<UserRow>(
    `SELECT id, email, password_hash, role FROM users WHERE id = $1`,
    [id]
  );
  return rows[0] && toUser(rows[0]);
}

export async function updateUserRole(id: string, role: User["role"]): Promise<void> {
  await getPool().query(`UPDATE users SET role = $1 WHERE id = $2`, [role, id]);
}
