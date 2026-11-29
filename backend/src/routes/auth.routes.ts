import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Response, Router } from "express";
import { z } from "zod";
import { sendEmail } from "../email/sender";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, signToken } from "../middleware/auth.middleware";
import { createAuthRateLimit } from "../middleware/rateLimit.middleware";
import { logAudit } from "../models/auditLog.repo";
import {
  createRefreshToken,
  revokeAllRefreshTokensForUser,
  revokeRefreshToken,
  rotateRefreshToken,
} from "../models/refreshTokens.repo";
import { createUser, findUserById, findUserByEmail, markEmailVerified, updateUserPassword } from "../models/users.repo";
import { consumeToken, createToken } from "../models/verificationTokens.repo";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const REFRESH_COOKIE = "refreshToken";
const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://localhost:5173";
const ONE_HOUR_MS = 60 * 60 * 1000;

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

async function sendVerificationEmail(userId: string, email: string): Promise<void> {
  const token = await createToken("email_verification_tokens", userId, 24 * ONE_HOUR_MS);
  await sendEmail({
    to: email,
    subject: "Verify your email",
    text: `Verify your email: ${FRONTEND_URL}/verify-email?token=${token}\nThis link expires in 24 hours.`,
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
        emailVerifiedAt: null,
      };
      await createUser(user);
      await logAudit({ actorId: user.id, action: "register", details: { email } });
      await sendVerificationEmail(user.id, user.email);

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

  const tokenSchema = z.object({ token: z.string().min(1) });

  authRouter.post(
    "/verify-email",
    asyncHandler(async (req, res) => {
      const parsed = tokenSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const userId = await consumeToken("email_verification_tokens", parsed.data.token);
      if (!userId) {
        return res.status(400).json({ error: "Invalid or expired verification link" });
      }
      await markEmailVerified(userId);
      await logAudit({ actorId: userId, action: "email_verified" });
      res.status(204).end();
    })
  );

  authRouter.post(
    "/resend-verification",
    authRateLimit,
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await findUserById(req.auth!.sub);
      if (!user) return res.status(404).json({ error: "User not found" });
      if (user.emailVerifiedAt) return res.status(204).end();
      await logAudit({ actorId: user.id, action: "email_verification_requested" });
      await sendVerificationEmail(user.id, user.email);
      res.status(204).end();
    })
  );

  const passwordResetRequestSchema = z.object({ email: z.string().email() });

  authRouter.post(
    "/password-reset/request",
    authRateLimit,
    asyncHandler(async (req, res) => {
      const parsed = passwordResetRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const user = await findUserByEmail(parsed.data.email);
      // Always the same response whether or not the email exists —
      // otherwise this endpoint becomes a way to probe which emails
      // are registered.
      if (user) {
        const token = await createToken("password_reset_tokens", user.id, ONE_HOUR_MS);
        await logAudit({ actorId: user.id, action: "password_reset_requested" });
        await sendEmail({
          to: user.email,
          subject: "Reset your password",
          text: `Reset your password: ${FRONTEND_URL}/reset-password?token=${token}\nThis link expires in 1 hour. If you didn't request this, ignore this email.`,
        });
      }
      res.status(204).end();
    })
  );

  const passwordResetConfirmSchema = z.object({ token: z.string().min(1), newPassword: z.string().min(8) });

  authRouter.post(
    "/password-reset/confirm",
    authRateLimit,
    asyncHandler(async (req, res) => {
      const parsed = passwordResetConfirmSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const userId = await consumeToken("password_reset_tokens", parsed.data.token);
      if (!userId) {
        return res.status(400).json({ error: "Invalid or expired reset link" });
      }
      await updateUserPassword(userId, await bcrypt.hash(parsed.data.newPassword, 12));
      // A password reset should end every existing session, not just
      // the device doing the reset — otherwise an attacker who was
      // already logged in keeps their access after the legitimate user
      // "secures" the account.
      await revokeAllRefreshTokensForUser(userId);
      await logAudit({ actorId: userId, action: "password_reset_completed" });
      res.status(204).end();
    })
  );

  return authRouter;
}
