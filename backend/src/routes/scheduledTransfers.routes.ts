import { Router } from "express";
import { z } from "zod";
import { findAccountById } from "../models/accounts.repo";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth } from "../middleware/auth.middleware";
import { logAudit } from "../models/auditLog.repo";
import {
  cancelScheduledTransfer,
  createScheduledTransfer,
  findScheduledTransferById,
  findScheduledTransfersByOwner,
} from "../models/scheduledTransfers.repo";

export const scheduledTransfersRouter = Router();
scheduledTransfersRouter.use(requireAuth);

const createSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  amountCents: z.number().int().positive(),
  recurrence: z.enum(["once", "daily", "weekly", "monthly"]),
  startAt: z.string().datetime().optional(),
});

scheduledTransfersRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const fromAccount = await findAccountById(parsed.data.fromAccountId);
    if (!fromAccount) {
      return res.status(404).json({ error: "Account not found" });
    }
    if (fromAccount.ownerId !== req.auth!.sub) {
      return res.status(403).json({ error: "Not your account" });
    }

    const schedule = await createScheduledTransfer({
      ownerId: req.auth!.sub,
      fromAccountId: parsed.data.fromAccountId,
      toAccountId: parsed.data.toAccountId,
      amountCents: parsed.data.amountCents,
      recurrence: parsed.data.recurrence,
      nextRunAt: parsed.data.startAt ? new Date(parsed.data.startAt) : new Date(),
    });
    await logAudit({
      actorId: req.auth!.sub,
      action: "scheduled_transfer_created",
      target: schedule.id,
      details: { amountCents: schedule.amountCents, recurrence: schedule.recurrence },
    });
    res.status(201).json(schedule);
  })
);

scheduledTransfersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await findScheduledTransfersByOwner(req.auth!.sub));
  })
);

scheduledTransfersRouter.post(
  "/:id/cancel",
  asyncHandler(async (req, res) => {
    const schedule = await findScheduledTransferById(req.params.id);
    if (!schedule) {
      return res.status(404).json({ error: "Schedule not found" });
    }
    if (schedule.ownerId !== req.auth!.sub) {
      return res.status(403).json({ error: "Not your schedule" });
    }
    await cancelScheduledTransfer(req.params.id);
    await logAudit({ actorId: req.auth!.sub, action: "scheduled_transfer_cancelled", target: req.params.id });
    res.status(204).end();
  })
);
