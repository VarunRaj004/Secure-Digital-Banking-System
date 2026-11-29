import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

async function openAccount(token: string) {
  const res = await request(app).post("/accounts").set("Authorization", `Bearer ${token}`);
  return res.body.id as string;
}

describe("deposits", () => {
  it("refuses a customer depositing into their own account", async () => {
    const customer = await registerAndLogin(`alice-${randomUUID()}@example.com`);
    const accountId = await openAccount(customer.token);

    const res = await request(app)
      .post(`/accounts/${accountId}/deposit`)
      .set("Authorization", `Bearer ${customer.token}`)
      .send({ amountCents: 1000 });

    expect(res.status).toBe(403);
  });

  it("lets an admin deposit into any account and records a ledger entry", async () => {
    const admin = await seedAdminAndLogin();
    const customer = await registerAndLogin(`bob-${randomUUID()}@example.com`);
    const accountId = await openAccount(customer.token);

    const deposit = await request(app)
      .post(`/accounts/${accountId}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 5000 });
    expect(deposit.status).toBe(200);
    expect(deposit.body.balanceCents).toBe(5000);

    const history = await request(app).get("/transfers").set("Authorization", `Bearer ${customer.token}`);
    expect(history.body.items).toHaveLength(1);
    expect(history.body.items[0]).toMatchObject({ type: "deposit", toAccountId: accountId, amountCents: 5000 });
    expect(history.body.nextCursor).toBeNull();
  });

  it("404s on a nonexistent account", async () => {
    const admin = await seedAdminAndLogin();
    const res = await request(app)
      .post(`/accounts/${randomUUID()}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 1000 });
    expect(res.status).toBe(404);
  });
});
