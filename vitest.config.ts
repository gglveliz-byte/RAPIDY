import { defineConfig } from "vitest/config";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "src"),
      "@contracts": path.resolve(templateRoot, "contracts"),
      "@db": path.resolve(templateRoot, "db"),
      db: path.resolve(templateRoot, "db"),
    },
  },
  test: {
    environment: "node",
    include: [
      "contracts/**/*.test.ts",
      "server/**/*.test.ts",
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "api/**/*.test.ts",
      "api/**/*.spec.ts",
    ],
  },
});
