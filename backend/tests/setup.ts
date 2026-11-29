import "dotenv/config";

// Functional tests legitimately log in many times per file against one
// shared app/rate-limiter instance; the real limit is exercised in
// rateLimit.test.ts instead, which overrides this to a low value for
// itself before calling createApp().
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5433/banking_test";
process.env.JWT_SECRET = process.env.JWT_SECRET ?? "test-secret";
process.env.AUTH_RATE_LIMIT_MAX = process.env.AUTH_RATE_LIMIT_MAX ?? "1000";
process.env.CORS_ORIGIN = "http://localhost:5173";
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? "silent";

import { runMigrations } from "../src/db/migrate";

await runMigrations();
