"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export interface HeaderSummaryState {
  /** Compact summary rendered in the sticky header. */
  content: ReactNode;
  /** True when the page has scrolled past the summary's sentinel. */
  active: boolean;
}

interface HeaderSummaryContextValue {
  summary: HeaderSummaryState | null;
  setSummary: (next: HeaderSummaryState | null) => void;
}

const HeaderSummaryContext = createContext<HeaderSummaryContextValue | null>(null);

/**
 * Shows a page-owned summary row in the sticky header while the page's own
 * heading is scrolled out of view.
 */
export function HeaderSummaryProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<HeaderSummaryState | null>(null);
  const value = useMemo(() => ({ summary, setSummary }), [summary]);
  return <HeaderSummaryContext.Provider value={value}>{children}</HeaderSummaryContext.Provider>;
}

export function useHeaderSummary(): HeaderSummaryContextValue | null {
  return useContext(HeaderSummaryContext);
}

/**
 * Whether a header summary should show: its sentinel has left the viewport
 * through the top edge.
 */
export function isSummaryActive(sentinelTop: number, isIntersecting: boolean): boolean {
  return !isIntersecting && sentinelTop < 0;
}
