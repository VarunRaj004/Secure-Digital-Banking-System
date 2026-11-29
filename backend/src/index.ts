import "dotenv/config";
import { createApp } from "./app";
import { runMigrations } from "./db/migrate";
import { logger } from "./logger";
import { runDueScheduledTransfers } from "./models/scheduledTransfers.repo";

const SCHEDULED_TRANSFER_POLL_MS = 60_000;

async function main() {
  await runMigrations();
  const app = createApp();
  const port = Number(process.env.PORT ?? 4000);
  app.listen(port, () => logger.info(`Backend listening on http://localhost:${port}`));

  setInterval(() => {
    runDueScheduledTransfers().catch((err) => logger.error({ err }, "scheduled transfer poll failed"));
  }, SCHEDULED_TRANSFER_POLL_MS);
}

main();
