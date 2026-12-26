import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

interface Assertion {
  name: string;
  level: string;
  threshold: { minScore?: number; maxNumericValue?: number };
}

interface LighthouseConfig {
  ci: {
    collect: { staticDistDir: string; url: string[]; numberOfRuns: number };
    assert: {
      assertions: Record<string, [string, { minScore?: number; maxNumericValue?: number }]>;
    };
    upload: { target: string; outputDir: string };
  };
}

const config = JSON.parse(readFileSync(root("lighthouserc.json"), "utf8")) as LighthouseConfig;

describe("Lighthouse CI performance budget", () => {
  it("audits the exported static site on the key coverage pages", () => {
    expect(config.ci.collect.staticDistDir).toBe("./apps/web/out");
    expect(config.ci.collect.url.length).toBeGreaterThanOrEqual(3);
    expect(config.ci.collect.url.some((url) => url.endsWith("/index.html"))).toBe(true);
    expect(config.ci.collect.url.some((url) => url.includes("/asset/"))).toBe(true);
  });

  it("sets failure-level budgets for scores, web vitals and resource sizes", () => {
    const assertions: Assertion[] = Object.entries(config.ci.assert.assertions).map(
      ([name, [level, threshold]]) => ({ name, level, threshold }),
    );
    expect(assertions.length).toBeGreaterThanOrEqual(8);
    expect(assertions.every((a) => a.level === "error")).toBe(true);
    const byName = new Map(assertions.map((a) => [a.name, a.threshold]));
    expect(byName.get("categories:performance")?.minScore).toBeGreaterThanOrEqual(0.8);
    expect(byName.get("largest-contentful-paint")?.maxNumericValue).toBeGreaterThan(0);
    expect(byName.get("cumulative-layout-shift")?.maxNumericValue).toBeLessThanOrEqual(0.1);
    expect(byName.get("resource-summary:script:size")?.maxNumericValue).toBeGreaterThan(0);
    expect(config.ci.upload.target).toBe("filesystem");
  });

  it("runs the budget check in a workflow on every pull request", () => {
    const workflow = readFileSync(root(".github/workflows/lighthouse.yml"), "utf8");
    expect(workflow).toContain("pull_request:");
    expect(workflow).toContain("npm run lighthouse");
    expect(workflow).toContain("npm run build -w @plimsoll/web");
  });
});
