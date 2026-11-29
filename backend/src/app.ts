import cors from "cors";
import express from "express";
import helmet from "helmet";
import { accountsRouter } from "./routes/accounts.routes";
import { auditRouter } from "./routes/audit.routes";
import { authRouter } from "./routes/auth.routes";
import { transfersRouter } from "./routes/transfers.routes";
import { usersRouter } from "./routes/users.routes";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
  app.use(express.json());

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/auth", authRouter);
  app.use("/accounts", accountsRouter);
  app.use("/transfers", transfersRouter);
  app.use("/users", usersRouter);
  app.use("/audit", auditRouter);

  return app;
}
