import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import "dotenv/config";
import { sqlite } from "../models/database";
import { createUser, findUserByEmail } from "../models/users.repo";

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env before seeding.");
    process.exit(1);
  }

  const existingAdmin = sqlite
    .prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`)
    .get();
  if (existingAdmin) {
    console.log("An admin already exists — refusing to seed another. Promote via the API instead.");
    process.exit(0);
  }

  if (findUserByEmail(email)) {
    console.error(`A user with ${email} already exists but is not an admin. Pick a different ADMIN_EMAIL.`);
    process.exit(1);
  }

  createUser({
    id: randomUUID(),
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: "admin",
  });
  console.log(`Seeded admin user: ${email}`);
}

main();
