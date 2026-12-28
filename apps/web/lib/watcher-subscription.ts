const STORAGE_KEY = "plimsoll:watcher-subs:v1";

export interface WatcherSubscription {
  sac: string;
  subscribedAt: string;
}

/** Base fee in stroops for the on-chain watcher subscription. */
export const BASE_FEE_STROOPS = 100;

function readStore(): WatcherSubscription[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is WatcherSubscription =>
        typeof v === "object" &&
        v !== null &&
        typeof (v as Record<string, unknown>).sac === "string" &&
        typeof (v as Record<string, unknown>).subscribedAt === "string",
    );
  } catch {
    return [];
  }
}

function writeStore(items: WatcherSubscription[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: silently skip.
  }
}

export function listSubscriptions(): WatcherSubscription[] {
  return readStore();
}

export function isSubscribed(sac: string): boolean {
  return readStore().some((s) => s.sac === sac);
}

export function addSubscription(sac: string): void {
  const items = readStore().filter((s) => s.sac !== sac);
  items.push({ sac, subscribedAt: new Date().toISOString() });
  writeStore(items);
}

export function removeSubscription(sac: string): void {
  writeStore(readStore().filter((s) => s.sac !== sac));
}

export function feeText(stroops: number = BASE_FEE_STROOPS): string {
  return `${stroops} stroops base fee`;
}
