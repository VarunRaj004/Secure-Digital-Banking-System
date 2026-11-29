// tests/setup.ts (vitest's setupFiles) runs in full before this file is
// even imported, so DATABASE_URL etc. are already set by the time
// createApp() is called below — no import-order workaround needed here
// now that the pool and rate limiter are both built lazily (see
// src/db/pool.ts and src/middleware/rateLimit.middleware.ts).
import { createApp } from "../../src/app";

export const app = createApp();
