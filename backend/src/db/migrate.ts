import { readdirSync, readFileSync } from "fs";
import path from "path";
import { getPool } from "./pool";

const MIGRATIONS_DIR = path.join(__dirname, "../../migrations");

// Arbitrary fixed id for the advisory lock below — any constant works,
// it just has to be the same constant every time this runs.
const MIGRATION_LOCK_ID = 7_301_994;

// Safe to call concurrently — from multiple app instances starting at
// once during a deploy, or from several parallel test files' setup.
// The advisory lock means only one caller actually runs the apply loop
// at a time; the rest wait, then find there's nothing left to do. Each
// migration applies in its own transaction, so a half-applied one can
// never be recorded as done.
export async function runMigrations(): Promise<void> {
  const pool = getPool();
  const lockClient = await pool.connect();
  await lockClient.query(`SELECT pg_advisory_lock($1)`, [MIGRATION_LOCK_ID]);
  try {
    await applyPendingMigrations(pool);
  } finally {
    await lockClient.query(`SELECT pg_advisory_unlock($1)`, [MIGRATION_LOCK_ID]);
    lockClient.release();
  }
}

async function applyPendingMigrations(pool: ReturnType<typeof getPool>): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const applied = new Set(
    (await pool.query<{ name: string }>(`SELECT name FROM schema_migrations`)).rows.map((r) => r.name)
  );

  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}
