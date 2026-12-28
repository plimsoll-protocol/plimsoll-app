/**
 * The browser's connection state, kept small and testable here. The banner
 * component only wires these helpers to `navigator` and React.
 */

/** The parts of `navigator`/`window` the status helpers read. */
export interface NetworkStatusSource {
  onLine: boolean;
  addEventListener(type: "online" | "offline", listener: () => void): void;
  removeEventListener(type: "online" | "offline", listener: () => void): void;
}

/** Browsers that do not report `onLine` are treated as online. */
export function isOnline(source: Pick<NetworkStatusSource, "onLine"> | undefined): boolean {
  return source?.onLine !== false;
}

/** What the banner says while the browser reports no connection. */
export const OFFLINE_MESSAGE =
  "You are offline. Live coverage data cannot be fetched until the connection returns.";

/**
 * Listen for the browser's `online` and `offline` events. The callback runs
 * once immediately with the current state, so callers do not need a second
 * read. Returns an unsubscribe function.
 */
export function subscribeNetworkStatus(
  source: NetworkStatusSource | undefined,
  onChange: (online: boolean) => void,
): () => void {
  if (!source) return () => {};

  const update = () => onChange(isOnline(source));
  source.addEventListener("online", update);
  source.addEventListener("offline", update);
  update();

  return () => {
    source.removeEventListener("online", update);
    source.removeEventListener("offline", update);
  };
}
