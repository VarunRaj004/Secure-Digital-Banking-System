import rateLimit from "express-rate-limit";

// A factory, not a module-level singleton: AUTH_RATE_LIMIT_MAX must be
// read at the time createApp() is called, not at the time this module
// is imported. A singleton built eagerly at import time can read a
// stale/default env value if something imports this module before a
// test (or any other caller) finishes setting process.env — exactly
// the class of bug the old SQLite test setup hit.
export function createAuthRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 10),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many attempts. Try again later." },
  });
}
