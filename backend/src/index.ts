import cors from "cors";
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import { accountsRouter } from "./routes/accounts.routes";
import { authRouter } from "./routes/auth.routes";
import { transfersRouter } from "./routes/transfers.routes";
import { usersRouter } from "./routes/users.routes";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.use("/auth", authRouter);
app.use("/accounts", accountsRouter);
app.use("/transfers", transfersRouter);
app.use("/users", usersRouter);

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`Backend listening on http://localhost:${port}`));
