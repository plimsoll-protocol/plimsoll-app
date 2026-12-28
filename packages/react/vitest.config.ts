import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // The SDK is resolved from source so these tests do not depend on
  // `npm run build -w @plimsoll/sdk` having run first.
  resolve: {
    alias: {
      "@plimsoll/sdk": root("../sdk/src/index.ts"),
    },
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
  },
});
