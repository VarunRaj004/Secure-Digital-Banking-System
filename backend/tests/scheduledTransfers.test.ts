import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";
import { runDueScheduledTransfers } from "../src/models/scheduledTransfers.repo";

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

describe("scheduled transfers", () => {
  it("creates a schedule only for an account the caller owns", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`sched-${randomUUID()}@example.com`);
    const intruder = await registerAndLogin(`sched2-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 10000);
    const to = await openFundedAccount(owner.token, admin.token, 0);

    const forbidden = await request(app)
      .post("/scheduled-transfers")
      .set("Authorization", `Bearer ${intruder.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 1000, recurrence: "once" });
    expect(forbidden.status).toBe(403);

    const ok = await request(app)
      .post("/scheduled-transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 1000, recurrence: "once" });
    expect(ok.status).toBe(201);
    expect(ok.body.active).toBe(true);
  });

  it("a one-time schedule executes once it's due and then deactivates", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`sched3-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 10000);
    const to = await openFundedAccount(owner.token, admin.token, 0);

    const created = await request(app)
      .post("/scheduled-transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 3000, recurrence: "once" });

    await runDueScheduledTransfers();

    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const balances = new Map(accounts.body.map((a: { id: string; balanceCents: number }) => [a.id, a.balanceCents]));
    expect(balances.get(from)).toBe(7000);
    expect(balances.get(to)).toBe(3000);

    const list = await request(app).get("/scheduled-transfers").set("Authorization", `Bearer ${owner.token}`);
    const schedule = list.body.find((s: { id: string }) => s.id === created.body.id);
    expect(schedule.active).toBe(false);

    // Running it again must not re-execute a deactivated schedule.
    await runDueScheduledTransfers();
    const accountsAgain = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const balancesAgain = new Map(
      accountsAgain.body.map((a: { id: string; balanceCents: number }) => [a.id, a.balanceCents])
    );
    expect(balancesAgain.get(from)).toBe(7000);
  });

  it("a recurring schedule advances next_run_at and stays active after running", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`sched4-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 10000);
    const to = await openFundedAccount(owner.token, admin.token, 0);

    const created = await request(app)
      .post("/scheduled-transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 1000, recurrence: "daily" });

    await runDueScheduledTransfers();

    const list = await request(app).get("/scheduled-transfers").set("Authorization", `Bearer ${owner.token}`);
    const schedule = list.body.find((s: { id: string }) => s.id === created.body.id);
    expect(schedule.active).toBe(true);
    expect(new Date(schedule.nextRunAt).getTime()).toBeGreaterThan(new Date(created.body.nextRunAt).getTime());

    // Not due again yet — a second poll right away must not transfer again.
    await runDueScheduledTransfers();
    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const balances = new Map(accounts.body.map((a: { id: string; balanceCents: number }) => [a.id, a.balanceCents]));
    expect(balances.get(to)).toBe(1000);
  });

  it("a failed one-time schedule (insufficient funds) deactivates with the error recorded", async () => {
    const owner = await registerAndLogin(`sched5-${randomUUID()}@example.com`);
    const from = (await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`)).body.id;
    const to = (await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`)).body.id;

    await request(app)
      .post("/scheduled-transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 500, recurrence: "once" });

    await runDueScheduledTransfers();

    const list = await request(app).get("/scheduled-transfers").set("Authorization", `Bearer ${owner.token}`);
    const schedule = list.body[0];
    expect(schedule.active).toBe(false);
    expect(schedule.lastError).toBe("Insufficient funds");
  });

  it("cancelling a schedule stops it from ever running", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`sched6-${randomUUID()}@example.com`);
    const from = await openFundedAccount(owner.token, admin.token, 10000);
    const to = await openFundedAccount(owner.token, admin.token, 0);

    const created = await request(app)
      .post("/scheduled-transfers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ fromAccountId: from, toAccountId: to, amountCents: 1000, recurrence: "once" });

    const cancel = await request(app)
      .post(`/scheduled-transfers/${created.body.id}/cancel`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(cancel.status).toBe(204);

    await runDueScheduledTransfers();
    const accounts = await request(app).get("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const balances = new Map(accounts.body.map((a: { id: string; balanceCents: number }) => [a.id, a.balanceCents]));
    expect(balances.get(from)).toBe(10000);
  });
});
