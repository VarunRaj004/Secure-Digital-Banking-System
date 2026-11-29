import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { listAuditLog } from "../models/auditLog.repo";

export const auditRouter = Router();
auditRouter.use(requireAuth, requireRole("admin"));

auditRouter.get("/", (_req, res) => {
  res.json(listAuditLog());
});
