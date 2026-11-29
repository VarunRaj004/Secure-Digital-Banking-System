import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { logAudit } from "../models/auditLog.repo";
import { findUserById, updateUserRole } from "../models/users.repo";

export const usersRouter = Router();
usersRouter.use(requireAuth);

const roleSchema = z.object({ role: z.enum(["customer", "teller", "admin"]) });

usersRouter.patch(
  "/:id/role",
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const target = await findUserById(req.params.id);
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }
    await updateUserRole(req.params.id, parsed.data.role);
    await logAudit({
      actorId: req.auth!.sub,
      action: "role_change",
      target: req.params.id,
      details: { from: target.role, to: parsed.data.role },
    });
    const { passwordHash, ...safeUser } = (await findUserById(req.params.id))!;
    res.json(safeUser);
  })
);
