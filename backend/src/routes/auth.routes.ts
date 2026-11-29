import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Response, Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { signToken } from "../middleware/auth.middleware";
import { createAuthRateLimit } from "../middleware/rateLimit.middleware";
import { logAudit } from "../models/auditLog.repo";
import { createRefreshToken, revokeRefreshToken, rotateRefreshToken } from "../models/refreshTokens.repo";
import { createUser, findUserById, findUserByEmail } from "../models/users.repo";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const REFRESH_COOKIE = "refreshToken";

// Scoped to /auth so it's never sent on ordinary API calls — only on
// the handful of routes that actually need it.
function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/auth",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function createAuthRouter() {
  const authRouter = Router();
  // Only register/login are credential-guessing targets — refresh and
  // logout are gated by possessing a cookie, not a guessable secret,
  // so sharing this limiter with them would let an ordinary user who
  // reloads the page several times in 15 minutes get silently logged
  // out, which is a false positive this limiter was never meant to
  // catch.
  const authRateLimit = createAuthRateLimit();

  authRouter.post(
    "/register",
    authRateLimit,
    asyncHandler(async (req, res) => {
      const parsed = credentialsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const { email, password } = parsed.data;
      if (await findUserByEmail(email)) {
        return res.status(409).json({ error: "Email already registered" });
      }

      const user = {
        id: randomUUID(),
        email,
        passwordHash: await bcrypt.hash(password, 12),
        role: "customer" as const,
      };
      await createUser(user);
      await logAudit({ actorId: user.id, action: "register", details: { email } });

      res.status(201).json({ id: user.id, email: user.email, role: user.role });
    })
  );

  authRouter.post(
    "/login",
    authRateLimit,
    asyncHandler(async (req, res) => {
      const parsed = credentialsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const { email, password } = parsed.data;
      const user = await findUserByEmail(email);
      if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        await logAudit({ actorId: user?.id ?? null, action: "login_failure", details: { email } });
        return res.status(401).json({ error: "Invalid credentials" });
      }

      await logAudit({ actorId: user.id, action: "login_success" });
      const token = signToken({ sub: user.id, role: user.role });
      setRefreshCookie(res, await createRefreshToken(user.id));
      res.json({ token });
    })
  );

  // Silently mints a new short-lived access token from the httpOnly
  // refresh cookie, so a page reload (or a 15-minute-old access token)
  // doesn't force a fresh login as long as the refresh token — 7 days —
  // is still valid. Rotates the refresh token on every use.
  authRouter.post(
    "/refresh",
    asyncHandler(async (req, res) => {
      const presented = req.cookies?.[REFRESH_COOKIE];
      if (!presented) {
        return res.status(401).json({ error: "No refresh token" });
      }
      const rotated = await rotateRefreshToken(presented);
      if (!rotated) {
        res.clearCookie(REFRESH_COOKIE, { path: "/auth" });
        return res.status(401).json({ error: "Invalid or expired refresh token" });
      }
      const user = await findUserById(rotated.userId);
      if (!user) {
        res.clearCookie(REFRESH_COOKIE, { path: "/auth" });
        return res.status(401).json({ error: "User no longer exists" });
      }
      setRefreshCookie(res, rotated.newToken);
      res.json({ token: signToken({ sub: user.id, role: user.role }) });
    })
  );

  authRouter.post(
    "/logout",
    asyncHandler(async (req, res) => {
      const presented = req.cookies?.[REFRESH_COOKIE];
      if (presented) await revokeRefreshToken(presented);
      res.clearCookie(REFRESH_COOKIE, { path: "/auth" });
      res.status(204).end();
    })
  );

  return authRouter;
}
