import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { listAuditLog } from "../models/auditLog.repo";

export const auditRouter = Router();
auditRouter.use(requireAuth, requireRole("admin"));

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().uuid().optional(),
});

auditRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = pageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    res.json(await listAuditLog(parsed.data.limit, parsed.data.cursor));
  })
);
