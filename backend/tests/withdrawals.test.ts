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

describe("withdrawals", () => {
  it("lets the owner withdraw up to their balance", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`alice-${randomUUID()}@example.com`);
    const accountId = await openFundedAccount(owner.token, admin.token, 10000);

    const res = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountCents: 4000 });

    expect(res.status).toBe(201);
    expect(res.body.type).toBe("withdrawal");

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    expect(accounts.body[0].balanceCents).toBe(6000);
  });

  it("refuses to overdraw the account", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`bob-${randomUUID()}@example.com`);
    const accountId = await openFundedAccount(owner.token, admin.token, 1000);

    const res = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountCents: 1001 });

    expect(res.status).toBe(422);

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    expect(accounts.body[0].balanceCents).toBe(1000);
  });

  it("refuses to withdraw from an account that isn't the caller's", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`carol-${randomUUID()}@example.com`);
    const intruder = await registerAndLogin(`mallory-${randomUUID()}@example.com`);
    const accountId = await openFundedAccount(owner.token, admin.token, 5000);

    const res = await request(app)
      .post(`/accounts/${accountId}/withdraw`)
      .set("Authorization", `Bearer ${intruder.token}`)
      .send({ amountCents: 100 });

    expect(res.status).toBe(403);
  });
});
