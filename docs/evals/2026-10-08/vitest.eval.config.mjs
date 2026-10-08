import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["docs/evals/2026-10-08/corpus.eval.ts"],
    environment: "jsdom",
    testTimeout: 30000,
  },
});
