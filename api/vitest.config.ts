import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/security-misconfiguration.test.ts"],
    // run single-threaded to keep DB tests deterministic
    pool: "threads",
    poolOptions: { threads: { singleThread: true } },
    testTimeout: 30_000,
    env: { 
      NODE_ENV: "test", 
      AUTH_DISABLED: "1",
      SEED_DEFAULT_BUDGET: "1"
    },
    setupFiles: ['tests/setup.ts'],
  },
});
