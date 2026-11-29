import { randomUUID } from "crypto";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { createAccount, findAccountById, findAccountsByOwner } from "../models/accounts.repo";
import { logAudit } from "../models/auditLog.repo";
import {
  AccountNotFoundError,
  InsufficientFundsError,
  NotOwnerError,
  performWithdrawal,
  recordDeposit,
} from "../models/transactions.repo";

export const accountsRouter = Router();
accountsRouter.use(requireAuth);

accountsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await findAccountsByOwner(req.auth!.sub));
  })
);

accountsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const account = {
      id: randomUUID(),
      ownerId: req.auth!.sub,
      balanceCents: 0,
      currency: "USD",
    };
    await createAccount(account);
    res.status(201).json(account);
  })
);

const amountSchema = z.object({ amountCents: z.number().int().positive() });

// Deposits are how money enters the system at all, so only staff can do
// it — a customer can't just credit their own account.
accountsRouter.post(
  "/:id/deposit",
  requireRole("teller", "admin"),
  asyncHandler(async (req, res) => {
    const parsed = amountSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    if (!(await findAccountById(req.params.id))) {
      return res.status(404).json({ error: "Account not found" });
    }
    await recordDeposit(req.params.id, parsed.data.amountCents, req.auth!.sub);
    await logAudit({
      actorId: req.auth!.sub,
      action: "deposit",
      target: req.params.id,
      details: { amountCents: parsed.data.amountCents },
    });
    res.status(200).json(await findAccountById(req.params.id));
  })
);

// A customer can withdraw from their own account, same as an ATM — this
// is the only way money leaves the system entirely (vs. a transfer,
// which only moves it between two accounts inside the system).
accountsRouter.post(
  "/:id/withdraw",
  asyncHandler(async (req, res) => {
    const parsed = amountSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const transaction = await performWithdrawal({
        callerId: req.auth!.sub,
        accountId: req.params.id,
        amountCents: parsed.data.amountCents,
      });
      await logAudit({
        actorId: req.auth!.sub,
        action: "withdrawal",
        target: req.params.id,
        details: { amountCents: parsed.data.amountCents },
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
