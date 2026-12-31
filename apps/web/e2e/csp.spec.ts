import { expect, test } from "@playwright/test";
import { ASSET_SAC, mockIndexer } from "./fixtures";

// The exported pages are checked with their real Content-Security-Policy. A
// policy that blocks one of Next's inline scripts stops hydration, and every
// page is then an empty shell that still answers 200.
test.describe("content security policy", () => {
  for (const [name, path] of [
    ["dashboard", "/"],
    ["asset page", `/asset/?sac=${ASSET_SAC}`],
  ] as const) {
    test(`${name} hydrates with no script blocked`, async ({ page }) => {
      const blocked: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error" && /Content Security Policy/i.test(m.text())) {
          blocked.push(m.text());
        }
      });
      await mockIndexer(page);
      await page.goto(path);
      await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
      await expect(page.getByText(/100(\.\d+)?%/).first()).toBeVisible();
      expect(blocked).toEqual([]);
    });
  }
});
