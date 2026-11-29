import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

async function openFundedAccount(ownerToken: string, adminToken: string, amountCents: number) {
  const account = await request(app).post("/accounts").set("Authorization", `Bearer ${ownerToken}`);
  if (amountCents > 0) {
    await request(app)
      .post(`/accounts/${account.body.id}/deposit`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ amountCents });
  }
  return account.body.id as string;
}

describe("transfers", () => {
  it("moves money between two of the caller's accounts", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`alice-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 10000);
    const to = await openFundedAccount(owner.token, admin.token, 0);

    const res = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 3000 });
    expect(res.status).toBe(201);

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const balances = accounts.body.map((a: { id: string; balanceCents: number }) => [a.id, a.balanceCents]);
    expect(new Map(balances).get(from)).toBe(7000);
    expect(new Map(balances).get(to)).toBe(3000);
  });

  it("leaves balances untouched when funds are insufficient", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`bob-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 500);
    const to = await openFundedAccount(owner.token, admin.token, 0);

    const res = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 501 });
    expect(res.status).toBe(422);

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const balances = accounts.body.map((a: { id: string; balanceCents: number }) => [a.id, a.balanceCents]);
    // The failed transfer must not have partially debited the source —
    // this is exactly the crash-safety property the SQLite transaction
    // (vs. the original in-memory Map version) exists to guarantee.
    expect(new Map(balances).get(from)).toBe(500);
    expect(new Map(balances).get(to)).toBe(0);
  });

  it("refuses to move money out of an account the caller doesn't own", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`carol-${randomUUID()}@example.com`);
    const intruder = await registerAndLogin(`mallory-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 5000);
    const to = await openFundedAccount(intruder.token, admin.token, 0);

    const res = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${intruder.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 100 });
    expect(res.status).toBe(403);
  });

  it("404s when either account doesn't exist", async () => {
    const owner = await registerAndLogin(`dave-${randomUUID()}@example.com`);
    const res = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: randomUUID(), toAccountId: randomUUID(), amountCents: 100 });
    expect(res.status).toBe(404);
  });
});
