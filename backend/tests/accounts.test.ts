import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

describe("accounts", () => {
  it("rejects access without a token", async () => {
    const res = await request(app).get("/accounts");
    expect(res.status).toBe(401);
  });

  it("opens an account at a zero balance", async () => {
    const { token } = await registerAndLogin(`alice-${randomUUID()}@example.com`);
    const res = await request(app).post("/accounts").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(201);
    expect(res.body.balanceCents).toBe(0);
  });

  it("only lists accounts owned by the caller", async () => {
    const alice = await registerAndLogin(`alice-${randomUUID()}@example.com`);
    const bob = await registerAndLogin(`bob-${randomUUID()}@example.com`);

    await request(app).post("/accounts").set("Authorization", `Bearer ${alice.token}`);
    await request(app).post("/accounts").set("Authorization", `Bearer ${bob.token}`);

    const aliceAccounts = await request(app).get("/accounts").set("Authorization", `Bearer ${alice.token}`);
    expect(aliceAccounts.body).toHaveLength(1);

    const bobAccounts = await request(app).get("/accounts").set("Authorization", `Bearer ${bob.token}`);
    expect(bobAccounts.body).toHaveLength(1);
    expect(bobAccounts.body[0].id).not.toBe(aliceAccounts.body[0].id);
  });
});
