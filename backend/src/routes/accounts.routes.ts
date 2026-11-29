import { randomUUID } from "crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { createAccount, depositToAccount, findAccountById, findAccountsByOwner } from "../models/accounts.repo";

export const accountsRouter = Router();
accountsRouter.use(requireAuth);

accountsRouter.get("/", (req, res) => {
  res.json(findAccountsByOwner(req.auth!.sub));
});

accountsRouter.post("/", (req, res) => {
  const account = {
    id: randomUUID(),
    ownerId: req.auth!.sub,
    balanceCents: 0,
    currency: "USD",
  };
  createAccount(account);
  res.status(201).json(account);
});

const depositSchema = z.object({ amountCents: z.number().int().positive() });

// Deposits are how money enters the system at all, so only staff can do
// it — a customer can't just credit their own account.
accountsRouter.post("/:id/deposit", requireRole("teller", "admin"), (req, res) => {
  const parsed = depositSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  if (!findAccountById(req.params.id)) {
    return res.status(404).json({ error: "Account not found" });
  }
  res.status(200).json(depositToAccount(req.params.id, parsed.data.amountCents));
});
