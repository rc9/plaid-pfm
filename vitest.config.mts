import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    environment: "node",
    include: [
      "**/*.test.ts",
      "**/*.test.tsx",
      "scripts/test-pwa.ts",
      "scripts/test-plaid-config.ts",
      "scripts/test-auth.ts",
    ],
    exclude: [
      "**/node_modules/**",
      "**/.next/**",
      "scripts/test-db.ts",
      "scripts/test-stage-db.ts",
      "scripts/test-postgres.ts",
    ],
  },
});
