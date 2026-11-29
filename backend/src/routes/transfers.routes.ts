import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth } from "../middleware/auth.middleware";
import { findAccountsByOwner } from "../models/accounts.repo";
import { logAudit } from "../models/auditLog.repo";
import {
  AccountNotFoundError,
  findTransactionsForAccounts,
  InsufficientFundsError,
  NotOwnerError,
  performTransfer,
} from "../models/transactions.repo";

export const transfersRouter = Router();
transfersRouter.use(requireAuth);

const transferSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  amountCents: z.number().int().positive(),
});

transfersRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = transferSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }

    try {
      const transaction = await performTransfer({ callerId: req.auth!.sub, ...parsed.data });
      await logAudit({
        actorId: req.auth!.sub,
        action: "transfer",
        target: parsed.data.toAccountId,
        details: parsed.data,
      });
      res.status(201).json(transaction);
    } catch (err) {
      if (err instanceof AccountNotFoundError) return res.status(404).json({ error: "Account not found" });
      if (err instanceof NotOwnerError) return res.status(403).json({ error: "Not your account" });
      if (err instanceof InsufficientFundsError) return res.status(422).json({ error: "Insufficient funds" });
      throw err;
    }
  })
);

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().uuid().optional(),
});

transfersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = pageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const ownedAccountIds = (await findAccountsByOwner(req.auth!.sub)).map((a) => a.id);
    res.json(await findTransactionsForAccounts(ownedAccountIds, parsed.data.limit, parsed.data.cursor));
  })
);
