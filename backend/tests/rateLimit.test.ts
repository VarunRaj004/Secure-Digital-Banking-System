import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

// Deliberately not using helpers/testApp.ts — that file's app is built
// with a high limit so the other test files aren't throttled. This
// overrides it to a low value for just this file's app instance before
// calling createApp(), which reads it at call time (see
// src/middleware/rateLimit.middleware.ts), so the hoisting of the
// `import` above doesn't matter here.
process.env.AUTH_RATE_LIMIT_MAX = "5";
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
