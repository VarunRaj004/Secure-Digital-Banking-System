import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

async function openFundedAccount(ownerToken: string, adminToken: string, amountCents: number) {
  const account = await request(app).post("/accounts").set("Authorization", `Bearer ${ownerToken}`);
  await request(app)
    .post(`/accounts/${account.body.id}/deposit`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ amountCents });
  return account.body.id as string;
}

describe("idempotency keys", () => {
  it("replays the cached response instead of withdrawing twice", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`idem-${randomUUID()}@example.com`);
    const accountId = await openFundedAccount(owner.token, admin.token, 10000);
    const key = randomUUID();

    const first = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .set("Idempotency-Key", key)
      .send({ amountCents: 3000 });
    expect(first.status).toBe(201);

    const retry = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .set("Idempotency-Key", key)
      .send({ amountCents: 3000 });
    expect(retry.status).toBe(201);
    expect(retry.body.id).toBe(first.body.id); // exact same transaction, not a new one

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    // 10000 - 3000 = 7000, not 4000 — the withdrawal only actually ran once.
    expect(accounts.body[0].balanceCents).toBe(7000);
  });

  it("rejects reusing a key with a different request body", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`idem2-${randomUUID()}@example.com`);
    const accountId = await openFundedAccount(owner.token, admin.token, 10000);
    const key = randomUUID();

    const first = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .set("Idempotency-Key", key)
      .send({ amountCents: 1000 });
    expect(first.status).toBe(201);

    const reused = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .set("Idempotency-Key", key)
      .send({ amountCents: 2000 }); // different amount, same key
    expect(reused.status).toBe(409);
  });

  it("rejects reusing a key across two different accounts, even with an identical body", async () => {
    // If the hash only covered the body, this would wrongly look like
    // a replay of the first withdrawal (same amountCents) and return
    // its cached response instead of correctly flagging key reuse.
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`idem3-${randomUUID()}@example.com`);
    const accountA = await openFundedAccount(owner.token, admin.token, 5000);
    const accountB = await openFundedAccount(owner.token, admin.token, 5000);
    const key = randomUUID();

    const withdrawA = await request(app)
      .post(`/accounts/${accountA}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .set("Idempotency-Key", key)
      .send({ amountCents: 500 });
    expect(withdrawA.status).toBe(201);

    const withdrawB = await request(app)
      .post(`/accounts/${accountB}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .set("Idempotency-Key", key)
      .send({ amountCents: 500 });
    expect(withdrawB.status).toBe(409);
  });

  it("without a key, behaves exactly as before (no accidental caching)", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`idem4-${randomUUID()}@example.com`);
    const accountId = await openFundedAccount(owner.token, admin.token, 10000);

    await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountCents: 1000 });
    await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountCents: 1000 });

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    expect(accounts.body[0].balanceCents).toBe(8000); // both really ran: 10000 - 1000 - 1000
  });
});
