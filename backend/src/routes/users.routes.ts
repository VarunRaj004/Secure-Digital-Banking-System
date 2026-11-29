import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { findUserById, updateUserRole } from "../models/users.repo";

export const usersRouter = Router();
usersRouter.use(requireAuth);

const roleSchema = z.object({ role: z.enum(["customer", "teller", "admin"]) });

usersRouter.patch("/:id/role", requireRole("admin"), (req, res) => {
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  if (!findUserById(req.params.id)) {
    return res.status(404).json({ error: "User not found" });
  }
  updateUserRole(req.params.id, parsed.data.role);
  const { passwordHash, ...safeUser } = findUserById(req.params.id)!;
  res.json(safeUser);
});
