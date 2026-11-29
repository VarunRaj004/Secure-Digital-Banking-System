import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import request from "supertest";
import { createUser } from "../../src/models/users.repo";
import { app } from "./testApp";

export async function registerAndLogin(email: string, password = "password123") {
  await request(app).post("/auth/register").send({ email, password });
  const res = await request(app).post("/auth/login").send({ email, password });
  return { token: res.body.token as string };
}

// Bypasses the API (there's no HTTP route that can create the first
// admin — that's the whole point of the role-promotion gate) by writing
// directly through the repo, the same way the real seed-admin script does.
export async function seedAdminAndLogin(email = `admin-${randomUUID()}@example.com`, password = "password123") {
  await createUser({ id: randomUUID(), email, passwordHash: await bcrypt.hash(password, 12), role: "admin" });
  const res = await request(app).post("/auth/login").send({ email, password });
  return { token: res.body.token as string, email };
}
