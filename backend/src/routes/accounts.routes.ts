import { randomUUID } from "crypto";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { withIdempotency } from "../middleware/idempotency";
import { AccountNotEmptyError, closeAccount, createAccount, findAccountById, findAccountsByOwner } from "../models/accounts.repo";
import { logAudit } from "../models/auditLog.repo";
import {
  AccountNotFoundError,
  ClosedAccountError,
  findTransactionsForAccountInRange,
  InsufficientFundsError,
  NotOwnerError,
  performWithdrawal,
  recordDeposit,
} from "../models/transactions.repo";
import { generateStatementPdf } from "../statements/generateStatementPdf";

export const accountsRouter = Router();
accountsRouter.use(requireAuth);

accountsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await findAccountsByOwner(req.auth!.sub));
  })
);

const createAccountSchema = z.object({ currency: z.enum(["USD", "EUR", "GBP", "JPY"]).optional() });

accountsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const account = {
      id: randomUUID(),
      ownerId: req.auth!.sub,
      balanceCents: 0,
      currency: parsed.data.currency ?? ("USD" as const),
      closedAt: null,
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
    await withIdempotency(req, res, async () => {
      try {
        await recordDeposit(req.params.id, parsed.data.amountCents, req.auth!.sub);
        await logAudit({
          actorId: req.auth!.sub,
          action: "deposit",
          target: req.params.id,
          details: { amountCents: parsed.data.amountCents },
        });
        return { status: 200, body: await findAccountById(req.params.id) };
      } catch (err) {
        if (err instanceof AccountNotFoundError) return { status: 404, body: { error: "Account not found" } };
        if (err instanceof ClosedAccountError) return { status: 422, body: { error: "Account is closed" } };
        throw err;
      }
    });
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
    await withIdempotency(req, res, async () => {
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
        return { status: 201, body: transaction };
      } catch (err) {
        if (err instanceof AccountNotFoundError) return { status: 404, body: { error: "Account not found" } };
        if (err instanceof ClosedAccountError) return { status: 422, body: { error: "Account is closed" } };
        if (err instanceof NotOwnerError) return { status: 403, body: { error: "Not your account" } };
        if (err instanceof InsufficientFundsError) return { status: 422, body: { error: "Insufficient funds" } };
        throw err;
      }
    });
  })
);

// Closing is permanent and, like a real bank, only allowed once the
// account is drained to zero — closeAccount() enforces that atomically
// (see accounts.repo) rather than as a separate check-then-act step.
accountsRouter.post(
  "/:id/close",
  asyncHandler(async (req, res) => {
    const account = await findAccountById(req.params.id);
    if (!account) {
      return res.status(404).json({ error: "Account not found" });
    }
    if (account.ownerId !== req.auth!.sub) {
      return res.status(403).json({ error: "Not your account" });
    }
    if (account.closedAt) {
      return res.status(422).json({ error: "Account is already closed" });
    }
    try {
      const closed = await closeAccount(req.params.id);
      await logAudit({ actorId: req.auth!.sub, action: "account_closed", target: req.params.id });
      res.json(closed);
    } catch (err) {
      if (err instanceof AccountNotEmptyError) {
        return res.status(422).json({ error: "Account must have a zero balance to close" });
      }
      throw err;
    }
  })
);

const statementQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  format: z.enum(["json", "pdf"]).optional(),
});

accountsRouter.get(
  "/:id/statement",
  asyncHandler(async (req, res) => {
    const parsed = statementQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const account = await findAccountById(req.params.id);
    if (!account) {
      return res.status(404).json({ error: "Account not found" });
    }
    if (account.ownerId !== req.auth!.sub) {
      return res.status(403).json({ error: "Not your account" });
    }

    const to = parsed.data.to ? new Date(parsed.data.to) : new Date();
    const from = parsed.data.from ? new Date(parsed.data.from) : new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const transactions = await findTransactionsForAccountInRange(account.id, from, to);

    if (parsed.data.format === "pdf") {
      const pdf = await generateStatementPdf(account, transactions, from, to);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="statement-${account.id}.pdf"`);
      res.send(pdf);
      return;
    }
    res.json({ account, from: from.toISOString(), to: to.toISOString(), transactions });
  })
);
