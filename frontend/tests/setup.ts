import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// React Testing Library's automatic cleanup-between-tests only
// registers itself when it detects global test hooks (jest/vitest
// `globals: true`). This config deliberately keeps `globals: false` —
// consistent with the explicit-imports style used everywhere else in
// this project — so cleanup has to be wired up by hand instead.
afterEach(() => {
  cleanup();
});
