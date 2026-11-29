import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Router } from "express";
import { z } from "zod";
import { signToken } from "../middleware/auth.middleware";
import { createAuthRateLimit } from "../middleware/rateLimit.middleware";
import { logAudit } from "../models/auditLog.repo";
import { createUser, findUserByEmail } from "../models/users.repo";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export function createAuthRouter() {
  const authRouter = Router();
  authRouter.use(createAuthRateLimit());

  authRouter.post("/register", async (req, res) => {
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
  });

  authRouter.post("/login", async (req, res) => {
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
    res.json({ token });
  });

  return authRouter;
}
