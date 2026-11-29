import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { listAuditLog } from "../models/auditLog.repo";

export const auditRouter = Router();
auditRouter.use(requireAuth, requireRole("admin"));

auditRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await listAuditLog());
  })
);
