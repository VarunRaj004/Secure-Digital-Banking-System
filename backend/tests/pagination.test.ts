import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerAndLogin, seedAdminAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";

describe("transaction history pagination", () => {
  it("pages through transactions without skipping or repeating, newest first", async () => {
    const admin = await seedAdminAndLogin();
    const owner = await registerAndLogin(`page-${randomUUID()}@example.com`);
    const account = await request(app).post("/accounts").set("Authorization", `Bearer ${owner.token}`);
    const accountId = account.body.id as string;

    // 5 separate deposits, so 5 distinct transaction rows to page through.
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post(`/accounts/${accountId}/deposit`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ amountCents: 100 });
    }

    const seenIds: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 5; i++) {
      const page = await request(app)
        .get("/transfers")
        .query({ limit: 2, ...(cursor ? { cursor } : {}) })
        .set("Authorization", `Bearer ${owner.token}`);
      expect(page.status).toBe(200);
      seenIds.push(...page.body.items.map((t: { id: string }) => t.id));
      cursor = page.body.nextCursor ?? undefined;
      if (!cursor) break;
    }

    expect(new Set(seenIds).size).toBe(5); // no duplicates
    expect(seenIds).toHaveLength(5); // nothing skipped

    const createdAts = (
      await request(app).get("/transfers").query({ limit: 5 }).set("Authorization", `Bearer ${owner.token}`)
    ).body.items.map((t: { createdAt: string }) => t.createdAt);
    expect(createdAts).toEqual([...createdAts].sort().reverse()); // newest first
  });
});

describe("audit log pagination", () => {
  it("accepts limit and cursor query params", async () => {
    const admin = await seedAdminAndLogin();
    const firstPage = await request(app)
      .get("/audit")
      .query({ limit: 1 })
      .set("Authorization", `Bearer ${admin.token}`);
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.items).toHaveLength(1);
    expect(firstPage.body.nextCursor).toBeTruthy();

    const secondPage = await request(app)
      .get("/audit")
      .query({ limit: 1, cursor: firstPage.body.nextCursor })
      .set("Authorization", `Bearer ${admin.token}`);
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.items[0]?.id).not.toBe(firstPage.body.items[0].id);
  });

  it("rejects a malformed cursor", async () => {
    const admin = await seedAdminAndLogin();
    const res = await request(app)
      .get("/audit")
      .query({ cursor: "not-a-uuid" })
      .set("Authorization", `Bearer ${admin.token}`);
    expect(res.status).toBe(400);
  });
});
