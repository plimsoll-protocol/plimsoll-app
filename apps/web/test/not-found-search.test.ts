import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NotFound from "../app/not-found";
import { notFoundSuggestions } from "../lib/not-found";
import { DOC_ENTRIES, PAGE_ENTRIES, assetEntries, type SearchEntry } from "../lib/search";

const asset = {
  sac: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
  code: "USDC",
  issuer: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
};

const entries: SearchEntry[] = [...assetEntries([asset]), ...PAGE_ENTRIES, ...DOC_ENTRIES];

describe("notFoundSuggestions", () => {
  it("offers useful pages and listed assets before anything is typed", () => {
    const suggestions = notFoundSuggestions(entries, "");
    expect(suggestions.map((entry) => entry.id)).toEqual([
      "page:/",
      "page:/reporters/",
      "page:/report/",
      "page:/about/",
      `asset:${asset.sac}`,
    ]);
  });

  it("uses the normal search ranking for a typed query", () => {
    const suggestions = notFoundSuggestions(entries, "USDC");
    expect(suggestions[0]?.id).toBe(`asset:${asset.sac}`);
  });

  it("finds reporters by their page name", () => {
    const suggestions = notFoundSuggestions(entries, "reporters");
    expect(suggestions[0]?.href).toBe("/reporters/");
  });

  it("respects the limit and returns nothing for an unknown term", () => {
    expect(notFoundSuggestions(entries, "", 2)).toHaveLength(2);
    expect(notFoundSuggestions(entries, "no-such-thing-anywhere")).toEqual([]);
  });
});

describe("404 page", () => {
  it("offers a search field and suggested links", () => {
    const html = renderToStaticMarkup(createElement(NotFound));
    expect(html).toContain("Page not found");
    expect(html).toContain('type="search"');
    expect(html).toContain("Search for what you were looking for");
    expect(html).toContain('role="search"');
    expect(html).toContain('href="/reporters"');
    expect(html).toContain('href="/report"');
    expect(html).toContain('aria-live="polite"');
  });
});
