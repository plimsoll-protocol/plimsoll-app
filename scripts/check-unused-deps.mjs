#!/usr/bin/env node
// Runs depcheck in each workspace and fails when a declared dependency is unused
// or an imported package is missing from package.json.
import path from "node:path";
import { fileURLToPath } from "node:url";
import depcheck from "depcheck";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Packages depcheck cannot see being used, with the reason:
// - root: depcheck is this checker, and @axe-core/playwright is used by
//   apps/web (which declares it itself).
// - sdk: buffer is imported to ship the browser polyfill (depcheck treats it as
//   a Node built-in), @size-limit/file is loaded by size-limit via config,
//   prettier is an optional import resolved from the root devDependencies, and
//   examples import the package by its own name.
const workspaces = [
  {
    name: "root",
    dir: root,
    ignoreMatches: ["depcheck", "@axe-core/playwright"],
  },
  {
    name: "@plimsoll/web",
    dir: path.join(root, "apps/web"),
    ignoreMatches: [],
  },
  {
    name: "@plimsoll/sdk",
    dir: path.join(root, "packages/sdk"),
    ignoreMatches: ["buffer", "@size-limit/file", "prettier", "@plimsoll/sdk"],
  },
];

let failed = false;

for (const workspace of workspaces) {
  const result = await depcheck(workspace.dir, {
    ignoreMatches: workspace.ignoreMatches,
    ignoreDirs: ["dist", "out", ".next", "coverage"],
    ignorePatterns: ["**/*.d.mts"],
  });

  const unused = [...result.dependencies, ...result.devDependencies];
  const missing = Object.keys(result.missing);

  if (unused.length === 0 && missing.length === 0) {
    console.log(`ok  ${workspace.name}`);
    continue;
  }

  failed = true;
  console.error(`FAIL ${workspace.name}`);
  for (const dep of unused) {
    console.error(`  unused: ${dep}`);
  }
  for (const [dep, files] of Object.entries(result.missing)) {
    console.error(`  missing: ${dep} (imported by ${files.join(", ")})`);
  }
}

if (failed) {
  console.error("Fix the dependencies above or add a reason to scripts/check-unused-deps.mjs.");
  process.exit(1);
}
