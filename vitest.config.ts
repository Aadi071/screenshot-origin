import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    sequence: { concurrent: true },
    // Browsers and pictures keep the processor busy.
    maxConcurrency: 3,
    maxWorkers: 3,
  },
});
