import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: [
      "tests/**/*.test.ts",
      "packages/**/*.test.ts",
      "apps/**/*.test.ts",
    ],
    coverage: {
      reporter: ["text", "json", "html"],
    },
    testTimeout: 20000,
  },
  resolve: {
    alias: {
      "@vd/shared": path.resolve(__dirname, "./packages/shared/src"),
      "@vd/database": path.resolve(__dirname, "./packages/database/src"),
    },
  },
});
