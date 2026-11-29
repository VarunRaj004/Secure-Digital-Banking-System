import rateLimit from "express-rate-limit";

// Keyed by IP, so this limits brute-force guessing against any single
// account from one source, not the account itself (which would let an
// attacker lock a victim out by deliberately failing their login).
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again later." },
});
