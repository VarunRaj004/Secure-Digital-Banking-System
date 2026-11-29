import request from "supertest";
import { describe, expect, it } from "vitest";

// Deliberately not using helpers/testApp.ts — that file sets a high
// limit so the other test files aren't throttled. This file needs the
// opposite: a low limit so the test trips it in a handful of requests
// instead of eleven real ones, and its own in-memory DB.
process.env.DATABASE_FILE = ":memory:";
process.env.JWT_SECRET = "test-secret";
process.env.AUTH_RATE_LIMIT_MAX = "5";
const { createApp } = await import("../src/app");
const app = createApp();

describe("auth rate limiting", () => {
  it("blocks login attempts once the configured limit is exceeded", async () => {
    const attempt = () =>
      request(app).post("/auth/login").send({ email: "nobody@example.com", password: "wrongpass" });

    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push(await attempt());
    }

    expect(results.slice(0, 5).every((r) => r.status === 401)).toBe(true);
    expect(results[5].status).toBe(429);
  });
});
