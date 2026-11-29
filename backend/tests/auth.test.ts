import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "./helpers/testApp";

function uniqueEmail() {
  return `user-${randomUUID()}@example.com`;
}

describe("auth", () => {
  it("registers a new user as a customer", async () => {
    const email = uniqueEmail();
    const res = await request(app).post("/auth/register").send({ email, password: "password123" });
    expect(res.status).toBe(201);
    expect(res.body.role).toBe("customer");
  });

  it("rejects a weak password", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email: uniqueEmail(), password: "short" });
    expect(res.status).toBe(400);
  });

  it("rejects a duplicate email", async () => {
    const email = uniqueEmail();
    await request(app).post("/auth/register").send({ email, password: "password123" });
    const res = await request(app).post("/auth/register").send({ email, password: "password123" });
    expect(res.status).toBe(409);
  });

  it("logs in with correct credentials and returns a JWT", async () => {
    const email = uniqueEmail();
    await request(app).post("/auth/register").send({ email, password: "password123" });
    const res = await request(app).post("/auth/login").send({ email, password: "password123" });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
  });

  it("rejects an incorrect password without revealing whether the email exists", async () => {
    const email = uniqueEmail();
    await request(app).post("/auth/register").send({ email, password: "password123" });
    const wrongPassword = await request(app).post("/auth/login").send({ email, password: "wrongpass1" });
    const unknownEmail = await request(app)
      .post("/auth/login")
      .send({ email: uniqueEmail(), password: "password123" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownEmail.body.error);
  });
});
