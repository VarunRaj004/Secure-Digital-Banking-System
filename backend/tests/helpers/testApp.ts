// Static `import` statements are hoisted above all other code under ES
// module semantics, which is how Vitest loads this file — so setting
// process.env here would run too late if createApp were imported
// statically. A dynamic import is not hoisted, so it genuinely runs
// after the env vars below are set. Vitest isolates each test file's
// module graph by default, so every file that imports this gets its own
// fresh in-memory DB rather than sharing one.
process.env.DATABASE_FILE = ":memory:";
process.env.JWT_SECRET = "test-secret";
process.env.CORS_ORIGIN = "http://localhost:5173";
// Functional tests legitimately log in many times per file against one
// shared app/rate-limiter instance; the real limit is exercised in
// rateLimit.test.ts instead, which sets its own low value.
process.env.AUTH_RATE_LIMIT_MAX = "1000";

const { createApp } = await import("../../src/app");

export const app = createApp();
