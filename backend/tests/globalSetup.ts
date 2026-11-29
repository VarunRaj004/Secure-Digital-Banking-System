import "dotenv/config";
import { DEFAULT_TEST_DATABASE_URL } from "./testEnv";

// Runs once, in its own process, before any test file's worker starts.
// Without this, every parallel test file's own setup would race to
// apply pending migrations via the same advisory lock (see
// src/db/migrate.ts) — harmless once migrations are already applied,
// but on a cold CI run (fresh DB, several pending migrations) that
// serialization can push the first tests to actually run past their
// 5-second default timeout, which is exactly what happened locally
// right after adding three new migrations in one sitting.
export default async function globalSetup() {
  process.env.DATABASE_URL = process.env.DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const { runMigrations } = await import("../src/db/migrate");
  await runMigrations();
}
