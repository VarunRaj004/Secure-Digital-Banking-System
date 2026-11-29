// Shared between globalSetup.ts and setup.ts, which run in separate
// processes (globalSetup's process.env changes don't propagate to the
// worker processes that actually run test files) — so both need this
// same default independently rather than one setting it for the other.
export const DEFAULT_TEST_DATABASE_URL = "postgres://postgres:postgres@localhost:5433/banking_test";
