import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  // Pretty, human-readable output locally; structured JSON (pino's
  // default) in production, where something else (Docker logs, a log
  // aggregator) is what actually reads these lines.
  transport:
    process.env.NODE_ENV === "production"
      ? undefined
      : { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } },
});
