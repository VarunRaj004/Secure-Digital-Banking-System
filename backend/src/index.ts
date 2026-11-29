import "dotenv/config";
import { createApp } from "./app";
import { runMigrations } from "./db/migrate";
import { logger } from "./logger";

async function main() {
  await runMigrations();
  const app = createApp();
  const port = Number(process.env.PORT ?? 4000);
  app.listen(port, () => logger.info(`Backend listening on http://localhost:${port}`));
}

main();
