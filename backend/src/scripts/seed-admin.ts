import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import "dotenv/config";
import { getPool } from "../db/pool";
import { runMigrations } from "../db/migrate";
import { createUser, findUserByEmail } from "../models/users.repo";

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env before seeding.");
    process.exit(1);
  }

  await runMigrations();

  const { rows } = await getPool().query(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`);
  if (rows[0]) {
    console.log("An admin already exists — refusing to seed another. Promote via the API instead.");
    process.exit(0);
  }

  if (await findUserByEmail(email)) {
    console.error(`A user with ${email} already exists but is not an admin. Pick a different ADMIN_EMAIL.`);
    process.exit(1);
  }

  await createUser({
    id: randomUUID(),
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: "admin",
    emailVerifiedAt: null,
  });
  console.log(`Seeded admin user: ${email}`);
  process.exit(0);
}

main();
