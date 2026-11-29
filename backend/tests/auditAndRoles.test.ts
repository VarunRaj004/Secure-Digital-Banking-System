import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

describe("role promotion", () => {
  it("refuses a non-admin promoting anyone, including themselves", async () => {
    const customer = await registerAndLogin(`alice-${randomUUID()}@example.com`);
    const me = await request(app).get("/transfers").set("Authorization", `Bearer ${customer.token}`);
    expect(me.status).toBe(200); // sanity: token works at all

    const payload = JSON.parse(
      Buffer.from(customer.token.split(".")[1], "base64").toString()
    );
    const res = await request(app)
      .patch(`/users/${payload.sub}/role`)
      .set("Authorization", `Bearer ${customer.token}`)
      .send({ role: "admin" });
    expect(res.status).toBe(403);
  });

  it("lets an admin promote a customer to teller", async () => {
    const admin = await seedAdminAndLogin();
    const customer = await registerAndLogin(`bob-${randomUUID()}@example.com`);
    const payload = JSON.parse(Buffer.from(customer.token.split(".")[1], "base64").toString());

    const res = await request(app)
      .patch(`/users/${payload.sub}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "teller" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("teller");
    expect(res.body.passwordHash).toBeUndefined();
  });

  it("404s when promoting a nonexistent user", async () => {
    const admin = await seedAdminAndLogin();
    const res = await request(app)
      .patch(`/users/${randomUUID()}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "teller" });
    expect(res.status).toBe(404);
  });
});

describe("audit log", () => {
  it("is admin-only", async () => {
    const customer = await registerAndLogin(`carol-${randomUUID()}@example.com`);
    const res = await request(app).get("/audit").set("Authorization", `Bearer ${customer.token}`);
    expect(res.status).toBe(403);
  });

  it("records login failures, successful logins, and registrations", async () => {
    const email = `dave-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });
    await request(app).post("/auth/login").send({ email, password: "wrongpassword" });
    await request(app).post("/auth/login").send({ email, password: "password123" });

    const admin = await seedAdminAndLogin();
    const res = await request(app).get("/audit").set("Authorization", `Bearer ${admin.token}`);
    expect(res.status).toBe(200);

    const actions = res.body.items.map((entry: { action: string }) => entry.action);
    expect(actions).toContain("register");
    expect(actions).toContain("login_failure");
    expect(actions).toContain("login_success");
  });
});
