import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "./helpers/testApp";
import { sendEmail } from "../src/email/sender";

vi.mock("../src/email/sender", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

function extractToken(text: string): string {
  const match = text.match(/token=([a-f0-9]+)/);
  if (!match) throw new Error(`no token found in email text: ${text}`);
  return match[1];
}

function lastEmailText(): string {
  const calls = vi.mocked(sendEmail).mock.calls;
  return calls[calls.length - 1][0].text;
}

describe("password reset", () => {
  it("resets the password and the new password works for login", async () => {
    const email = `reset-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });
    vi.mocked(sendEmail).mockClear();

    const requestRes = await request(app).post("/auth/password-reset/request").send({ email });
    expect(requestRes.status).toBe(204);
    const token = extractToken(lastEmailText());

    const confirmRes = await request(app)
      .post("/auth/password-reset/confirm")
      .send({ token, newPassword: "newpassword456" });
    expect(confirmRes.status).toBe(204);

    const oldLogin = await request(app).post("/auth/login").send({ email, password: "password123" });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/auth/login").send({ email, password: "newpassword456" });
    expect(newLogin.status).toBe(200);
  });

  it("revokes existing sessions when the password is reset", async () => {
    const email = `reset2-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });
    const login = await request(app).post("/auth/login").send({ email, password: "password123" });
    const refreshCookieHeader = (login.headers["set-cookie"] as unknown as string[]).find((c) =>
      c.startsWith("refreshToken=")
    )!;
    const cookie = refreshCookieHeader.split(";")[0];

    vi.mocked(sendEmail).mockClear();
    await request(app).post("/auth/password-reset/request").send({ email });
    const token = extractToken(lastEmailText());
    await request(app).post("/auth/password-reset/confirm").send({ token, newPassword: "newpassword456" });

    const refreshAttempt = await request(app).post("/auth/refresh").set("Cookie", cookie);
    expect(refreshAttempt.status).toBe(401);
  });

  it("does not reveal whether an email is registered", async () => {
    const known = `reset3-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email: known, password: "password123" });

    const knownRes = await request(app).post("/auth/password-reset/request").send({ email: known });
    const unknownRes = await request(app)
      .post("/auth/password-reset/request")
      .send({ email: `nobody-${randomUUID()}@example.com` });

    expect(knownRes.status).toBe(unknownRes.status);
    expect(knownRes.body).toEqual(unknownRes.body);
  });

  it("rejects a reused or garbage reset token", async () => {
    const email = `reset4-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });
    vi.mocked(sendEmail).mockClear();
    await request(app).post("/auth/password-reset/request").send({ email });
    const token = extractToken(lastEmailText());

    await request(app).post("/auth/password-reset/confirm").send({ token, newPassword: "newpassword456" });
    const replay = await request(app)
      .post("/auth/password-reset/confirm")
      .send({ token, newPassword: "yetanother789" });
    expect(replay.status).toBe(400);

    const garbage = await request(app)
      .post("/auth/password-reset/confirm")
      .send({ token: "not-a-real-token", newPassword: "password123" });
    expect(garbage.status).toBe(400);
  });
});
