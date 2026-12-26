#!/usr/bin/env node
/**
 * TypeScript strict-mode enforcement.
 *
 * Every tsconfig in the repository must extend `tsconfig.base.json`, and the
 * merged options must keep the strict family on. A new package cannot quietly
 * opt out of strict mode: the script discovers every tsconfig under apps/ and
 * packages/, so a config that is not listed here is still checked.
 *
 * Run with `npm run typecheck:strict`. `npm run typecheck` runs it first, so CI
 * fails before `tsc` when a config stops being strict.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = join(ROOT, "tsconfig.base.json");
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "out",
  ".next",
  ".git",
  ".turbo",
  "coverage",
  "playwright-report",
  "test-results",
]);

/** Flags every config must enable. */
const REQUIRED_FLAGS = [
  "strict",
  "noUncheckedIndexedAccess",
  "noImplicitOverride",
  "noFallthroughCasesInSwitch",
  "forceConsistentCasingInFileNames",
];

/** Flags in the `strict` family; a config must not switch any of them off. */
const STRICT_FAMILY = [
  "strictNullChecks",
  "noImplicitAny",
  "noImplicitThis",
  "alwaysStrict",
  "strictBindCallApply",
  "strictFunctionTypes",
  "strictPropertyInitialization",
  "useUnknownInCatchVariables",
  "strictBuiltinIteratorReturn",
];

/** Extra flags required for published packages under packages/. */
const PACKAGE_FLAGS = ["exactOptionalPropertyTypes", "verbatimModuleSyntax"];

function rel(file) {
  return relative(ROOT, file).split("\\").join("/");
}

/** Every `tsconfig*.json` under apps/ and packages/, plus the base config. */
function discover(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      discover(join(dir, entry.name), found);
      continue;
    }
    if (/^tsconfig.*\.json$/.test(entry.name)) found.push(join(dir, entry.name));
  }
  return found;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/**
 * Merge a config with everything it extends. Returns the effective options and
 * the chain of files it extends, nearest first.
 */
function loadConfig(file, stack = []) {
  if (stack.includes(file)) {
    throw new Error(`circular "extends" chain: ${[...stack, file].map(rel).join(" -> ")}`);
  }
  const raw = readJson(file);
  let inherited = { options: {}, chain: [] };
  let target = null;

  if (typeof raw.extends === "string") {
    if (!raw.extends.startsWith(".")) {
      throw new Error(`"extends" must point at a local file, found "${raw.extends}"`);
    }
    target = resolve(
      dirname(file),
      raw.extends.endsWith(".json") ? raw.extends : `${raw.extends}.json`,
    );
    inherited = loadConfig(target, [...stack, file]);
  }

  return {
    options: { ...inherited.options, ...(raw.compilerOptions ?? {}) },
    chain: target ? [target, ...inherited.chain] : [],
  };
}

function checkFile(file) {
  const problems = [];
  const { options, chain } = loadConfig(file);
  const published = rel(file).startsWith("packages/");

  if (file !== BASE && !chain.includes(BASE)) {
    problems.push(`does not extend ${rel(BASE)}`);
  }
  for (const flag of REQUIRED_FLAGS) {
    if (options[flag] !== true) problems.push(`"${flag}" must be true`);
  }
  for (const flag of STRICT_FAMILY) {
    if (options[flag] === false) problems.push(`"${flag}" must not be disabled`);
  }
  if (published) {
    for (const flag of PACKAGE_FLAGS) {
      if (options[flag] !== true) problems.push(`"${flag}" must be true in a published package`);
    }
  }
  return problems;
}

function main() {
  const files = [
    BASE,
    ...discover(join(ROOT, "apps")),
    ...discover(join(ROOT, "packages")),
  ].sort();

  let failed = 0;
  for (const file of files) {
    let problems;
    try {
      problems = checkFile(file);
    } catch (error) {
      problems = [error instanceof Error ? error.message : String(error)];
    }
    if (problems.length === 0) {
      console.log(`ok    ${rel(file)}`);
      continue;
    }
    failed += 1;
    console.error(`fail  ${rel(file)}`);
    for (const problem of problems) console.error(`      - ${problem}`);
  }

  console.log(`\n${files.length - failed}/${files.length} tsconfig files are strict.`);
  if (failed > 0) {
    console.error("Fix the configs above; every package must stay in TypeScript strict mode.");
    process.exitCode = 1;
  }
}

main();
