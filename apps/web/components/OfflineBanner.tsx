"use client";

import { useSyncExternalStore } from "react";
import {
  OFFLINE_MESSAGE,
  isOnline,
  subscribeNetworkStatus,
  type NetworkStatusSource,
} from "@/lib/network-status";

// `navigator.onLine` holds the state, and `window` fires the online/offline events.
function browserSource(): NetworkStatusSource | undefined {
  if (typeof window === "undefined" || typeof navigator === "undefined") return undefined;
  return {
    get onLine() {
      return navigator.onLine;
    },
    addEventListener: (type, listener) => window.addEventListener(type, listener),
    removeEventListener: (type, listener) => window.removeEventListener(type, listener),
  };
}

// Stable across renders so React does not resubscribe on every paint.
function subscribe(callback: () => void): () => void {
  return subscribeNetworkStatus(browserSource(), callback);
}

function getSnapshot(): boolean {
  return isOnline(browserSource());
}

// The static export cannot know the connection state, so the first paint says online.
function getServerSnapshot(): boolean {
  return true;
}

/** Whether the browser currently reports a connection. */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** The banner itself, split out so tests can render either state without a browser. */
export function OfflineNotice({ online }: { online: boolean }) {
  if (online) return null;
  return (
    <div className="offline-banner" role="status" aria-live="polite" data-testid="offline-banner">
      <span className="offline-dot" aria-hidden="true" />
      {OFFLINE_MESSAGE}
    </div>
  );
}

/**
 * A site-wide banner shown while the browser reports that the connection is
 * lost. It appears on every page, including embedded widgets, and disappears
 * on its own when the browser fires the `online` event.
 */
export function OfflineBanner() {
  return <OfflineNotice online={useOnlineStatus()} />;
}
