import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

describe("closing an account", () => {
  it("closes an account with a zero balance", async () => {
    const owner = await registerAndLogin(`close-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);

    const res = await request(app)
      .post(`/accounts/${account.body.id}/close`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.closedAt).toBeTruthy();
  });

  it("refuses to close an account with a nonzero balance", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`close2-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    await request(app)
      .post(`/accounts/${account.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 500 });

    const res = await request(app)
      .post(`/accounts/${account.body.id}/close`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(422);
  });

  it("refuses to close someone else's account", async () => {
    const owner = await registerAndLogin(`close3-${randomUUID()}@example.com`);
    const intruder = await registerAndLogin(`close4-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);

    const res = await request(app)
      .post(`/accounts/${account.body.id}/close`)
      .set("Authorization", `Bearer ${intruder.token}`);
    expect(res.status).toBe(403);
  });

  it("rejects deposits, withdrawals, and transfers once an account is closed", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`close5-${randomUUID()}@example.com`);
    const closed = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const other = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    await request(app)
      .post(`/accounts/${closed.body.id}/close`)
      .set("Authorization", `Bearer ${owner.token}`);

    const deposit = await request(app)
      .post(`/accounts/${closed.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 100 });
    expect(deposit.status).toBe(422);

    const withdraw = await request(app)
      .post(`/accounts/${closed.body.id}/withdraw`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountCents: 100 });
    expect(withdraw.status).toBe(422);

    const transfer = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: other.body.id, toAccountId: closed.body.id, amountCents: 100 });
    expect(transfer.status).toBe(422);
  });

  it("404s closing a nonexistent account and 422s closing twice", async () => {
    const owner = await registerAndLogin(`close6-${randomUUID()}@example.com`);
    const notFound = await request(app)
      .post(`/accounts/${randomUUID()}/close`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(notFound.status).toBe(404);

    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    await request(app).post(`/accounts/${account.body.id}/close`).set("Authorization", `Bearer ${owner.token}`);
    const again = await request(app)
      .post(`/accounts/${account.body.id}/close`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(again.status).toBe(422);
  });
});
