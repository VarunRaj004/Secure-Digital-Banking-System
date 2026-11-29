import cookieParser from "cookie-parser";
import cors from "cors";
import express, { ErrorRequestHandler } from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./logger";
import { accountsRouter } from "./routes/accounts.routes";
import { auditRouter } from "./routes/audit.routes";
import { createAuthRouter } from "./routes/auth.routes";
import { scheduledTransfersRouter } from "./routes/scheduledTransfers.routes";
import { transfersRouter } from "./routes/transfers.routes";
import { usersRouter } from "./routes/users.routes";

export function createApp() {
  const app = express();

  app.use(helmet());
  // credentials: true + an explicit origin (never "*") is what lets the
  // browser actually send/receive the refresh-token cookie cross-origin
  // (frontend and backend run on different ports in dev).
  app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173", credentials: true }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/auth", createAuthRouter());
  app.use("/accounts", accountsRouter);
  app.use("/transfers", transfersRouter);
  app.use("/users", usersRouter);
  app.use("/audit", auditRouter);
  app.use("/scheduled-transfers", scheduledTransfersRouter);

  // Catches anything asyncHandler forwards via next(err) — a DB error,
  // or any other unexpected throw — so a failure returns a 500 instead
  // of leaving the request hanging with no response at all (Express 4
  // doesn't do this automatically for rejected promises).
  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    req.log?.error({ err }, "unhandled request error");
    res.status(500).json({ error: "Internal server error" });
  };
  app.use(errorHandler);

  return app;
}
