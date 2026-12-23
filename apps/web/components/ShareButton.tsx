"use client";

import { useEffect, useRef, useState } from "react";
import { copyToClipboard } from "@/lib/clipboard";

export interface ShareData {
  title?: string;
  text?: string;
  url: string;
}

export interface ShareNavigator {
  share?: (data: ShareData) => Promise<void>;
}

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

/**
 * Uses the native Web Share API when the browser offers it, and copies the URL
 * to the clipboard otherwise (or when sharing fails for a reason other than the
 * user cancelling).
 */
export async function shareOrCopy(
  data: ShareData,
  options: {
    nav?: ShareNavigator | undefined;
    clipboard?: Pick<Clipboard, "writeText">;
    doc?: Document;
  } = {},
): Promise<ShareOutcome> {
  const nav =
    options.nav ?? (typeof navigator === "undefined" ? undefined : (navigator as ShareNavigator));
  if (nav && typeof nav.share === "function") {
    try {
      await nav.share(data);
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "cancelled";
      // Fall through to the clipboard fallback.
    }
  }
  const copied = await copyToClipboard(data.url, options.clipboard, options.doc);
  return copied ? "copied" : "failed";
}

export function shareAnnouncement(outcome: ShareOutcome): string {
  switch (outcome) {
    case "shared":
      return "Shared";
    case "copied":
      return "Link copied";
    case "cancelled":
      return "";
    case "failed":
      return "Could not copy link";
  }
}

function ShareIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 10.5V2.5M8 2.5L5 5.5M8 2.5L11 5.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 6.5H3.5A1.5 1.5 0 0 0 2 8V12.5A1.5 1.5 0 0 0 3.5 14H12.5A1.5 1.5 0 0 0 14 12.5V8A1.5 1.5 0 0 0 12.5 6.5H10.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ShareButton({
  url,
  title,
  text,
  label = "Share",
  className = "secondary",
}: {
  /** Defaults to the current page URL when clicked. */
  url?: string;
  title: string;
  text?: string;
  label?: string;
  className?: string;
}) {
  const [status, setStatus] = useState<ShareOutcome | "idle">("idle");
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );

  const share = async () => {
    const target = url ?? (typeof window === "undefined" ? "" : window.location.href);
    if (!target) {
      setStatus("failed");
      return;
    }
    const outcome = await shareOrCopy({ title, text, url: target });
    setStatus(outcome);
    if (timeout.current) clearTimeout(timeout.current);
    if (outcome === "copied" || outcome === "failed") {
      timeout.current = setTimeout(() => setStatus("idle"), 2000);
    }
  };

  const announce = status === "idle" ? "" : shareAnnouncement(status);
  const showTip = status === "copied" || status === "failed";

  return (
    <span className="share-button">
      <button
        type="button"
        className={className}
        onClick={() => void share()}
        aria-label={label === "Share" ? `Share ${title}` : label}
        title={label}
      >
        <ShareIcon />
        {label}
      </button>
      {showTip ? (
        <span
          className={status === "failed" ? "copy-tooltip copy-tooltip-error" : "copy-tooltip"}
          role="tooltip"
        >
          {status === "copied" ? "Link copied!" : "Could not copy link"}
        </span>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {announce}
      </span>
    </span>
  );
}

export default ShareButton;
