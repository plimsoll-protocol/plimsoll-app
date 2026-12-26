"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { notFoundSuggestions } from "@/lib/not-found";
import {
  DOC_ENTRIES,
  KIND_LABELS,
  PAGE_ENTRIES,
  type SearchEntry,
} from "@/lib/search";
import { loadSearchData, type SearchData } from "@/lib/search-data";

const STATIC_ENTRIES: readonly SearchEntry[] = [...PAGE_ENTRIES, ...DOC_ENTRIES];

function go(entry: SearchEntry): void {
  if (entry.external) {
    window.open(entry.href, "_blank", "noopener,noreferrer");
  } else {
    window.location.assign(entry.href);
  }
}

/**
 * Search on the 404 page. Pages and docs are available immediately; listed
 * assets and reporters load in the background, and a failure there is stated
 * instead of hidden. The same ranking as the CMD/CTRL+K overlay is used.
 */
export function NotFoundSearch() {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [data, setData] = useState<SearchData | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSearchData().then((result) => {
      if (!cancelled) setData(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const entries = [...(data?.entries ?? []), ...STATIC_ENTRIES];
  const suggestions = notFoundSuggestions(entries, query);
  const typed = query.trim();
  const loading = data === null;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const first = suggestions[0];
    if (first) go(first);
  };

  return (
    <section className="not-found-search" aria-labelledby="not-found-search-heading">
      <h2 id="not-found-search-heading">Search for what you were looking for</h2>
      <form className="not-found-search-row" role="search" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor={inputId}>
          Search assets, reporters, pages and docs
        </label>
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Asset code, issuer, reporter or page"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button type="submit" className="secondary">
          Search
        </button>
      </form>

      <p className="sub" role="status" aria-live="polite">
        {typed
          ? suggestions.length === 0
            ? `Nothing matches “${typed}”. Try an asset code, an issuer address, a reporter or a page name.`
            : `${suggestions.length} suggestion${suggestions.length === 1 ? "" : "s"} for “${typed}”.`
          : loading
            ? "Suggested pages: assets and reporters are loading."
            : "Suggested pages and assets:"}
      </p>

      {suggestions.length > 0 ? (
        <ul className="not-found-suggestions" aria-label={typed ? "Search results" : "Suggestions"}>
          {suggestions.map((entry) => (
            <li key={entry.id} className="not-found-suggestion">
              {entry.external ? (
                <a href={entry.href} target="_blank" rel="noreferrer">
                  <span className="kind">{KIND_LABELS[entry.kind]}</span>
                  <span>
                    {entry.title} <span className="detail">{entry.detail}</span>
                  </span>
                </a>
              ) : (
                <Link href={entry.href}>
                  <span className="kind">{KIND_LABELS[entry.kind]}</span>
                  <span>
                    {entry.title} <span className="detail">{entry.detail}</span>
                  </span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {data && data.failed.length > 0 ? (
        <p className="sub" role="status">
          Could not load {data.failed.join(" and ")}, so those suggestions may be missing.
        </p>
      ) : null}
    </section>
  );
}
