"use client";

import { useEffect, useMemo, useRef } from "react";
import { tierLabel, type CoverageStatus, type Tier } from "@plimsoll/sdk";
import { isSummaryActive, useHeaderSummary } from "./HeaderSummary";
import { ratioText, statusLabel } from "./ui";

export interface StickyAssetSummaryProps {
  code: string;
  bps?: number;
  status: CoverageStatus;
  tier?: Tier;
}

/**
 * Marks where the asset heading ends and publishes a compact asset summary to
 * the sticky header once that marker scrolls above the viewport.
 */
export function StickyAssetSummary({ code, bps, status, tier }: StickyAssetSummaryProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const header = useHeaderSummary();
  const setSummary = header?.setSummary;

  const content = useMemo(
    () => (
      <>
        <span className="header-summary-code">{code}</span>
        <span className="header-summary-ratio">{ratioText(bps)}</span>
        <span className={`pill pill-${status}`}>{statusLabel(status)}</span>
        {tier !== undefined ? (
          <span className={`pill pill-tier pill-tier-${tier}`}>{tierLabel(tier)}</span>
        ) : null}
      </>
    ),
    [code, bps, status, tier],
  );

  const contentRef = useRef(content);
  const activeRef = useRef(false);

  useEffect(() => {
    contentRef.current = content;
    if (activeRef.current && setSummary) {
      setSummary({ content, active: true });
    }
  }, [content, setSummary]);

  useEffect(() => {
    if (!setSummary) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const apply = (active: boolean) => {
      activeRef.current = active;
      setSummary(active ? { content: contentRef.current, active: true } : null);
    };

    const clear = () => {
      activeRef.current = false;
      setSummary(null);
    };

    if (typeof IntersectionObserver === "undefined") {
      const check = () => apply(isSummaryActive(sentinel.getBoundingClientRect().top, false));
      apply(false);
      window.addEventListener("scroll", check, { passive: true });
      return () => {
        window.removeEventListener("scroll", check);
        clear();
      };
    }

    apply(false);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        apply(isSummaryActive(entry.boundingClientRect.top, entry.isIntersecting));
      },
      { threshold: 0 },
    );
    observer.observe(sentinel);

    return () => {
      observer.disconnect();
      clear();
    };
  }, [setSummary]);

  return <div ref={sentinelRef} className="asset-summary-sentinel" aria-hidden="true" />;
}
