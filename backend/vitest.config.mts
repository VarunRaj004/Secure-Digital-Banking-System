import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // better-sqlite3 is a native addon; running test files across
    // parallel worker threads caused intermittent failures under load.
    // This suite is small enough that sequential execution costs little.
    fileParallelism: false,
  },
});
