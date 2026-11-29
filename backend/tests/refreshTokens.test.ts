import { randomUUID } from "crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "./helpers/testApp";

function cookieHeader(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const cookies: string[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const refresh = cookies.find((c) => c.startsWith("refreshToken="));
  if (!refresh) throw new Error("no refreshToken cookie in response");
  return refresh.split(";")[0];
}

async function registerAndLoginWithCookie(email: string, password = "password123") {
  await request(app).post("/auth/register").send({ email, password });
  const res = await request(app).post("/auth/login").send({ email, password });
  return { token: res.body.token as string, cookie: cookieHeader(res) };
}

describe("refresh tokens", () => {
  it("sets an httpOnly refresh cookie on login", async () => {
    const email = `cookie-${randomUUID()}@example.com`;
    await request(app).post("/auth/register").send({ email, password: "password123" });
    const login = await request(app).post("/auth/login").send({ email, password: "password123" });

    const raw = login.headers["set-cookie"];
    const cookies: string[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const refresh = cookies.find((c) => c.startsWith("refreshToken="));
    expect(refresh).toBeTruthy();
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/Path=\/auth/i);
  });

  it("mints a new access token from a valid refresh cookie", async () => {
    const { cookie } = await registerAndLoginWithCookie(`refresh-${randomUUID()}@example.com`);
    const refreshed = await request(app).post("/auth/refresh").set("Cookie", cookie);
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.token).toBe("string");
  });

  it("rotates the refresh token, invalidating the old one", async () => {
    const { cookie } = await registerAndLoginWithCookie(`rotate-${randomUUID()}@example.com`);
    const first = await request(app).post("/auth/refresh").set("Cookie", cookie);
    expect(first.status).toBe(200);

    // Reusing the now-rotated-away original cookie must fail.
    const replay = await request(app).post("/auth/refresh").set("Cookie", cookie);
    expect(replay.status).toBe(401);
  });

  it("rejects a missing or garbage refresh cookie", async () => {
    const noCookie = await request(app).post("/auth/refresh");
    expect(noCookie.status).toBe(401);

    const garbage = await request(app).post("/auth/refresh").set("Cookie", "refreshToken=not-a-real-token");
    expect(garbage.status).toBe(401);
  });

  it("logout revokes the refresh token so it can no longer be used", async () => {
    const { cookie } = await registerAndLoginWithCookie(`logout-${randomUUID()}@example.com`);
    const logout = await request(app).post("/auth/logout").set("Cookie", cookie);
    expect(logout.status).toBe(204);

    const afterLogout = await request(app).post("/auth/refresh").set("Cookie", cookie);
    expect(afterLogout.status).toBe(401);
  });
});
