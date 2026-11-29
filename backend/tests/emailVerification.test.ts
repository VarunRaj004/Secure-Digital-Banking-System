import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { registerAndLogin } from "./helpers/auth";
import { app } from "./helpers/testApp";
import { sendEmail } from "../src/email/sender";

vi.mock("../src/email/sender", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

function extractToken(text: string): string {
  const match = text.match(/token=([a-f0-9]+)/);
  if (!match) throw new Error(`no token found in email text: ${text}`);
  return match[1];
}

describe("email verification", () => {
  it("sends a verification email on registration and the link verifies the account", async () => {
    const email = `verify-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });

    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: email, subject: expect.stringContaining("Verify") })
    );
    const token = extractToken(vi.mocked(sendEmail).mock.calls[0][0].text);

    const res = await request(app).post("/auth/verify-email").send({ token });
    expect(res.status).toBe(204);
  });

  it("rejects an already-used verification token", async () => {
    const email = `verify2-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });
    const token = extractToken(vi.mocked(sendEmail).mock.calls.at(-1)![0].text);

    await request(app).post("/auth/verify-email").send({ token });
    const replay = await request(app).post("/auth/verify-email").send({ token });
    expect(replay.status).toBe(400);
  });

  it("rejects a garbage token", async () => {
    const res = await request(app).post("/auth/verify-email").send({ token: "not-a-real-token" });
    expect(res.status).toBe(400);
  });

  it("resend-verification is a no-op once already verified", async () => {
    const email = `verify3-${randomUUID()}@example.com`;
    const { token: authToken } = await registerAndLogin(email);
    const verifyToken = extractToken(vi.mocked(sendEmail).mock.calls.at(-1)![0].text);
    await request(app).post("/auth/verify-email").send({ token: verifyToken });

    vi.mocked(sendEmail).mockClear();
    const res = await request(app).post("/auth/resend-verification").set("Authorization", `Bearer ${authToken}`);
    expect(res.status).toBe(204);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
