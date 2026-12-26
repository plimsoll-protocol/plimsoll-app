import { searchEntries, type SearchEntry } from "./search";

/** How many suggestions the 404 page shows at once. */
export const NOT_FOUND_SUGGESTION_LIMIT = 6;

/** Useful places to start when nothing has been typed. */
const STARTING_PAGE_IDS = [
  "page:/",
  "page:/reporters/",
  "page:/report/",
  "page:/about/",
] as const;

/**
 * What the 404 page offers.
 *
 * With a query, this is the normal site search, best first. With no query it
 * shows a few useful pages and up to two listed assets, so the visitor is not
 * left with an empty box.
 */
export function notFoundSuggestions(
  entries: readonly SearchEntry[],
  query: string,
  limit: number = NOT_FOUND_SUGGESTION_LIMIT,
): SearchEntry[] {
  const typed = query.trim();
  if (typed) return searchEntries(entries, typed, limit);

  const pages = STARTING_PAGE_IDS.map((id) => entries.find((entry) => entry.id === id)).filter(
    (entry): entry is SearchEntry => entry !== undefined,
  );
  const assets = entries
    .filter((entry) => entry.kind === "asset")
    .slice(0, Math.max(0, limit - pages.length));

  return [...pages, ...assets].slice(0, limit);
}
