import { Pool, types } from "pg";

// pg returns BIGINT (OID 20) as a string by default, to avoid precision
// loss outside Number.MAX_SAFE_INTEGER. Our amounts are cents on a demo
// bank, nowhere near that range, so parsing to a JS number is safe and
// avoids every call site having to know this column is "secretly" a
// string. This mutates the pg module globally, so it only needs doing
// once, here, rather than per-pool.
types.setTypeParser(20, (value) => parseInt(value, 10));

// Constructed lazily, on first call, instead of at module-import time.
// A module-level `new Pool(...)` would read process.env.DATABASE_URL at
// import time — which, under ESM import hoisting (Vitest's module
// system), can run before a test file's own env-var setup does. Reading
// it inside a function body means it's always read at call time, well
// after any setup has run, regardless of import order.
let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    pool = new Pool({ connectionString });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
