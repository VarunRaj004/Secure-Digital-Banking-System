import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

describe("multi-currency accounts", () => {
  it("opens an account in a chosen currency, defaulting to USD", async () => {
    const owner = await registerAndLogin(`cur-${randomUUID()}@example.com`);

    const usd = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    expect(usd.body.currency).toBe("USD");

    const eur = await request(app)
      .post("/accounts")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ currency: "EUR" });
    expect(eur.body.currency).toBe("EUR");
  });

  it("rejects an unsupported currency", async () => {
    const owner = await registerAndLogin(`cur2-${randomUUID()}@example.com`);
    const res = await request(app)
      .post("/accounts")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ currency: "XYZ" });
    expect(res.status).toBe(400);
  });

  it("refuses to transfer between accounts of different currencies", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`cur3-${randomUUID()}@example.com`);
    const usd = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const eur = await request(app)
      .post("/accounts")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ currency: "EUR" });
    await request(app)
      .post(`/accounts/${usd.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 1000 });

    const res = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: usd.body.id, toAccountId: eur.body.id, amountCents: 500 });
    expect(res.status).toBe(422);
  });

  it("allows a transfer between two accounts of the same non-default currency", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`cur4-${randomUUID()}@example.com`);
    const eur1 = await request(app)
      .post("/accounts")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ currency: "EUR" });
    const eur2 = await request(app)
      .post("/accounts")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ currency: "EUR" });
    await request(app)
      .post(`/accounts/${eur1.body.id}/deposit`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ amountCents: 1000 });

    const res = await request(app)
      .post("/transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: eur1.body.id, toAccountId: eur2.body.id, amountCents: 500 });
    expect(res.status).toBe(201);
  });
});
