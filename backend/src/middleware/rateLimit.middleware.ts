import rateLimit from "express-rate-limit";

// Keyed by IP, so this limits brute-force guessing against any single
// account from one source, not the account itself (which would let an
// attacker lock a victim out by deliberately failing their login).
// Configurable so tests can raise or lower it without touching the
// production default — functional tests that log in repeatedly need a
// high ceiling, while the dedicated rate-limit test needs a low one.
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again later." },
});
