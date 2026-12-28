import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Footer, Header } from "../components/SiteChrome";
import { PUBLIC_ROUTES } from "../lib/site";

/**
 * Navigation flow tests (#341): every route in the app must be reachable by
 * following internal links from the homepage, or be listed below as a
 * deliberate exclusion with a reason. Adding a page without linking it from
 * somewhere reachable fails this test.
 *
 * The link graph is built from source: each route's page (plus sibling
 * components in its directory and anything they import from components/ or
 * lib/) contributes its internal hrefs, and the shared header/footer chrome
 * contributes its links to every route. Helper-built hrefs such as
 * `comparisonHref()` and `reporterHref()` are followed into lib/, where the
 * returned path literal is picked up.
 */

const WEB_ROOT = fileURLToPath(new URL("..", import.meta.url));
const APP_DIR = join(WEB_ROOT, "app");

/** Routes intentionally not linked from site navigation, and why. */
const EXCLUDED: Record<string, string> = {
  "/admin/": "operator-only diagnostics page, opened directly by maintainers",
  "/badge/": "embed endpoint loaded by the badge snippet generated on the asset page",
  "/widget/": "embed endpoint loaded in third-party pages, without site chrome",
  "/admin/": "read-only contract admin view, not part of public site navigation",
};

/** Every route the static export serves, from `app/**\/page.tsx`. */
function appRoutes(): Map<string, string> {
  const routes = new Map<string, string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "page.tsx") {
        const segments = relative(APP_DIR, dirname(path)).split("/").filter(Boolean);
        routes.set(segments.length ? `/${segments.join("/")}/` : "/", path);
      }
    }
  };
  walk(APP_DIR);
  return routes;
}

const sourceCache = new Map<string, string>();
function source(path: string): string {
  let text = sourceCache.get(path);
  if (text === undefined) {
    text = readFileSync(path, "utf8");
    sourceCache.set(path, text);
  }
  return text;
}

/** Resolves an import specifier to a file under apps/web, or null. */
function resolveImport(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = join(WEB_ROOT, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return null;
  for (const candidate of [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Internal link targets written in one source file. */
function linkTargetsIn(text: string): string[] {
  const targets: string[] = [];
  const patterns = [
    /href="(\/[^"]*)"/g, // href="/report/"
    /href=\{`(\/[^`]*)`\}/g, // href={`/asset/?sac=${sac}`}
    /href:\s*"(\/[^"]*)"/g, // NAV entries and breadcrumb items
    /return\s+`(\/[^`]*)`/g, // helper-built hrefs in lib/ (comparisonHref, …)
    /return\s+"(\/[^"]*)"/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) targets.push(match[1]!);
  }
  return targets;
}

/** Link targets of a file plus everything it imports from components/ or lib/. */
function linkTargets(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const text = source(file);
  const targets = linkTargetsIn(text);
  for (const match of text.matchAll(/from\s+"([^"]+)"/g)) {
    const imported = resolveImport(file, match[1]!);
    if (imported && /\/(components|lib)\//.test(imported)) {
      targets.push(...linkTargets(imported, seen));
    }
  }
  return targets;
}

/** Normalises a link target to a route pattern: no query, trailing slash. */
function normalise(target: string): string {
  const path = target.split(/[?#]/)[0]!;
  return path.endsWith("/") ? path : `${path}/`;
}

/** True when a link target (possibly templated) lands on a route. */
function matchesRoute(target: string, route: string): boolean {
  const t = normalise(target).split("/").filter(Boolean);
  const r = route.split("/").filter(Boolean);
  if (t.length !== r.length) return false;
  return t.every(
    (segment, i) => segment === r[i] || segment.includes("${") || r[i]!.startsWith("["),
  );
}

/** Routes reachable from the homepage by following internal links. */
function reachableRoutes(routes: Map<string, string>): Set<string> {
  // Header/footer chrome wraps every page, so its links are on every route.
  const chrome = [
    ...linkTargets(join(WEB_ROOT, "components/SiteChrome.tsx")),
    ...linkTargets(join(WEB_ROOT, "components/SiteFrame.tsx")),
  ];
  const edges = new Map<string, Set<string>>();
  for (const [route, pageFile] of routes) {
    const dir = dirname(pageFile);
    const siblings = readdirSync(dir)
      .filter((name) => name.endsWith(".tsx"))
      .map((name) => join(dir, name));
    const targets = [...chrome, ...siblings.flatMap((file) => linkTargets(file))];
    edges.set(
      route,
      new Set([...routes.keys()].filter((r) => targets.some((t) => matchesRoute(t, r)))),
    );
  }
  const reached = new Set<string>(["/"]);
  const queue = ["/"];
  while (queue.length) {
    for (const next of edges.get(queue.pop()!) ?? []) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }
  return reached;
}

describe("navigation flow from the homepage", () => {
  const routes = appRoutes();
  const reached = reachableRoutes(routes);

  it("enumerates the app routes, including the homepage", () => {
    expect(routes.has("/")).toBe(true);
    expect(routes.size).toBeGreaterThan(10);
  });

  it("reaches every route from the homepage, or excludes it deliberately", () => {
    const unreachable = [...routes.keys()].filter(
      (route) => !reached.has(route) && !(route in EXCLUDED),
    );
    expect(
      unreachable,
      `routes not reachable from the homepage: ${unreachable.join(", ")}. ` +
        "Link them from a reachable page, or add them to EXCLUDED with a reason.",
    ).toEqual([]);
  });

  it("keeps exclusions honest: excluded routes exist and are not linked", () => {
    for (const [route, reason] of Object.entries(EXCLUDED)) {
      expect(routes.has(route), `${route} is excluded but is not a route`).toBe(true);
      expect(reason.length).toBeGreaterThan(10);
      expect(reached.has(route), `${route} is now reachable; remove it from EXCLUDED`).toBe(false);
    }
  });

  it("reaches every public (sitemap) route from the homepage", () => {
    for (const route of PUBLIC_ROUTES) {
      expect(routes.has(route), `${route} is in PUBLIC_ROUTES but is not a route`).toBe(true);
      expect(reached.has(route), `${route} is public but not reachable`).toBe(true);
    }
  });

  it("renders header navigation and footer links that land on real routes", () => {
    const html =
      renderToStaticMarkup(createElement(Header)) +
      renderToStaticMarkup(createElement(Footer, { rpcStatus: { state: "checking" } }));
    const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]!);
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) {
      expect(
        [...routes.keys()].some((route) => matchesRoute(href, route)),
        `chrome links to ${href}, which is not a route`,
      ).toBe(true);
    }
    // The main sections are one click from the homepage chrome.
    for (const route of ["/", "/reporters/", "/report/", "/list/", "/integrate/", "/about/"]) {
      expect(hrefs.map(normalise)).toContain(route);
    }
  });
});
