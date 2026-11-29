import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

describe("account statements", () => {
  it("returns transactions in range as JSON by default", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`stmt-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    await request(app)
      .post(`/accounts/${account.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 2500 });

    const res = await request(app)
      .get(`/accounts/${account.body.id}/statement`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.account.id).toBe(account.body.id);
    expect(res.body.transactions).toHaveLength(1);
    expect(res.body.transactions[0].amountCents).toBe(2500);
  });

  it("returns a PDF when format=pdf", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`stmt2-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    await request(app)
      .post(`/accounts/${account.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 1000 });

    const res = await request(app)
      .get(`/accounts/${account.body.id}/statement`)
      .query({ format: "pdf" })
      .set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(Buffer.from(res.body).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("excludes transactions outside the requested range", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`stmt3-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    await request(app)
      .post(`/accounts/${account.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 1000 });

    const future = new Date(Date.now() + 60_000);
    const res = await request(app)
      .get(`/accounts/${account.body.id}/statement`)
      .query({ from: future.toISOString(), to: new Date(future.getTime() + 1000).toISOString() })
      .set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.transactions).toHaveLength(0);
  });

  it("refuses to show another owner's statement", async () => {
    const owner = await registerAndLogin(`stmt4-${randomUUID()}@example.com`);
    const intruder = await registerAndLogin(`stmt5-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);

    const res = await request(app)
      .get(`/accounts/${account.body.id}/statement`)
      .set("Authorization", `Bearer ${intruder.token}`);
    expect(res.status).toBe(403);
  });
});
