import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sidebar } from "../components/Sidebar";
import { config } from "../lib/config";
import {
  DOCS_URL,
  SIDEBAR_COLLAPSED_KEY,
  isCurrentPath,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
  visibleNavItems,
  type StorageLike,
} from "../lib/nav";

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

function memoryStorage(): StorageLike & { value: (key: string) => string | null } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    value: (key) => map.get(key) ?? null,
  };
}

describe("navigation helpers", () => {
  it("marks only the matching route as current", () => {
    expect(isCurrentPath("/", "/")).toBe(true);
    expect(isCurrentPath("/", "/reporters/")).toBe(false);
    expect(isCurrentPath("/reporters/", "/reporters/")).toBe(true);
    expect(isCurrentPath("/reporters/", "/reporters/GABC/analytics/")).toBe(true);
    expect(isCurrentPath("/report/", "/reporters/")).toBe(false);
    expect(isCurrentPath("/report/", null)).toBe(false);
  });

  it("persists the collapsed state", () => {
    const storage = memoryStorage();
    expect(loadSidebarCollapsed(storage)).toBe(false);

    saveSidebarCollapsed(true, storage);
    expect(storage.value(SIDEBAR_COLLAPSED_KEY)).toBe("1");
    expect(loadSidebarCollapsed(storage)).toBe(true);

    saveSidebarCollapsed(false, storage);
    expect(storage.value(SIDEBAR_COLLAPSED_KEY)).toBe("0");
    expect(loadSidebarCollapsed(storage)).toBe(false);
  });

  it("survives blocked storage", () => {
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadSidebarCollapsed(blocked)).toBe(false);
    expect(() => saveSidebarCollapsed(true, blocked)).not.toThrow();
  });
});

describe("Sidebar", () => {
  const html = renderToStaticMarkup(createElement(Sidebar));

  it("renders an expandable desktop navigation landmark", () => {
    expect(html).toContain('class="sidebar"');
    expect(html).toContain('data-collapsed="false"');
    expect(html).toContain('aria-controls="sidebar-nav"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-label="Collapse navigation sidebar"');
    expect(html).toContain(
      '<nav id="sidebar-nav" class="sidebar-nav" aria-label="Sidebar navigation">',
    );
  });

  it("lists every primary route and the docs link", () => {
    for (const item of visibleNavItems(Boolean(config.indexerUrl))) {
      // next/link normalises the href it renders, so the trailing slash that
      // the nav entries carry for `trailingSlash: true` is not in the markup.
      const rendered = item.href === "/" ? "/" : item.href.replace(/\/$/, "");
      expect(html).toContain(`href="${rendered}"`);
      expect(html).toContain(`<span class="sidebar-label">${item.label}</span>`);
    }
    expect(html).toContain(`href="${DOCS_URL}"`);
    expect(html).toContain(">Docs</span>");
  });

  it("marks the active route for assistive technology", () => {
    const home = (html.match(/<a\b[^>]*>/g) ?? []).find((tag) => tag.includes('href="/"'));
    expect(home).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("has desktop-only styles, a collapsed width, and a focus ring", () => {
    expect(css).toContain("@media (min-width: 960px)");
    expect(css).toContain('.sidebar[data-collapsed="true"]');
    expect(css).toContain('.sidebar-link[aria-current="page"]');
    expect(css).toContain(".sidebar-toggle:focus-visible");
    expect(css).toMatch(/\.sidebar \{\n {2}display: none;/);
  });
});
