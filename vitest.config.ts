import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // The default of 1 second is too short on a busy computer.
    expect: { poll: { timeout: 30_000 } },
    sequence: { concurrent: true },
    // Browsers and pictures keep the processor busy.
    maxConcurrency: 3,
    maxWorkers: 3,
  },
});
