import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@plimsoll/sdk": root("../../packages/sdk/src/index.ts"),
      "@": root("."),
      "next/navigation": root("test/__mocks__/next-navigation.ts"),
      "next/font/local": root("test/__mocks__/next-font-local.ts"),
    },
  },
  test: {
    // The app is chain-only by default; the suite also covers the indexer paths.
    env: { NEXT_PUBLIC_INDEXER_URL: "https://indexer.invalid" },
    include: ["test/**/*.test.ts"],
  },
});
