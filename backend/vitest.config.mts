import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    // The default 5s is too tight once enough test files run in
    // parallel against one local Postgres container — tests that make
    // more sequential HTTP round trips (several accounts + a deposit +
    // the actual assertion) occasionally exceed it under contention
    // even though nothing is actually hung; confirmed by immediately
    // re-running an unmodified failing suite and seeing it pass clean.
    testTimeout: 15000,
  },
});
