/**
 * Smoke tests for the new feature pages: group dashboard, governance tracker,
 * and asset lifecycle timeline.  These pages are client components that read
 * from the indexer, so we test only their static shell (the Suspense fallback
 * and the default-export function exist and render without throwing).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

// Pages export a default React component; importing them here verifies they
// parse and export correctly without spinning up a Next.js dev server.
import GroupPage from "../app/group/page";
import GovernancePage from "../app/governance/page";
import TimelinePage from "../app/timeline/page";

describe("GroupPage", () => {
  it("renders a Suspense fallback without throwing", () => {
    // renderToStaticMarkup renders Suspense boundaries as their fallback.
    const html = renderToStaticMarkup(createElement(GroupPage));
    expect(typeof html).toBe("string");
    // The Skeleton fallback is present (or the page renders its shell).
    expect(html.length).toBeGreaterThan(0);
  });
});

describe("GovernancePage", () => {
  it("renders a Suspense fallback without throwing", () => {
    const html = renderToStaticMarkup(createElement(GovernancePage));
    expect(typeof html).toBe("string");
    expect(html.length).toBeGreaterThan(0);
  });
});

describe("TimelinePage", () => {
  it("renders a Suspense fallback without throwing", () => {
    const html = renderToStaticMarkup(createElement(TimelinePage));
    expect(typeof html).toBe("string");
    expect(html.length).toBeGreaterThan(0);
  });
});
