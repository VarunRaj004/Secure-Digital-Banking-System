import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth } from "../middleware/auth.middleware";
import { withIdempotency } from "../middleware/idempotency";
import { findAccountsByOwner } from "../models/accounts.repo";
import { logAudit } from "../models/auditLog.repo";
import {
  AccountNotFoundError,
  ClosedAccountError,
  CurrencyMismatchError,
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

    await withIdempotency(req, res, async () => {
      try {
        const transaction = await performTransfer({ callerId: req.auth!.sub, ...parsed.data });
        await logAudit({
          actorId: req.auth!.sub,
          action: "transfer",
          target: parsed.data.toAccountId,
          details: parsed.data,
        });
        return { status: 201, body: transaction };
      } catch (err) {
        if (err instanceof AccountNotFoundError) return { status: 404, body: { error: "Account not found" } };
        if (err instanceof ClosedAccountError) return { status: 422, body: { error: "Account is closed" } };
        if (err instanceof CurrencyMismatchError) {
          return { status: 422, body: { error: "Cannot transfer between accounts of different currencies" } };
        }
        if (err instanceof NotOwnerError) return { status: 403, body: { error: "Not your account" } };
        if (err instanceof InsufficientFundsError) return { status: 422, body: { error: "Insufficient funds" } };
        throw err;
      }
    });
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
