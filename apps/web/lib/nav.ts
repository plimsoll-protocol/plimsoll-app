export type NavIconName =
  | "assets"
  | "reporters"
  | "register"
  | "mainnet"
  | "analytics"
  | "group"
  | "governance"
  | "timeline"
  | "report"
  | "list"
  | "stake"
  | "integrate"
  | "about"
  | "settings";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIconName;
  /** The page has nothing to show without an indexer: the chain keeps no lists or history. */
  needsIndexer?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Assets", icon: "assets" },
  { href: "/reporters/", label: "Reporters", icon: "reporters", needsIndexer: true },
  { href: "/reporters/register/", label: "Register reporter", icon: "register" },
  { href: "/mainnet/", label: "Mainnet watch", icon: "mainnet" },
  { href: "/analytics/", label: "Analytics", icon: "analytics", needsIndexer: true },
  { href: "/group/", label: "Groups", icon: "group", needsIndexer: true },
  { href: "/governance/", label: "Governance", icon: "governance", needsIndexer: true },
  { href: "/timeline/", label: "Timeline", icon: "timeline", needsIndexer: true },
  { href: "/report/", label: "Post a report", icon: "report" },
  { href: "/list/", label: "List an asset", icon: "list" },
  { href: "/stake/", label: "Reporter stake", icon: "stake" },
  { href: "/integrate/", label: "Integrate", icon: "integrate" },
  { href: "/about/", label: "How it works", icon: "about" },
  { href: "/settings/", label: "Alert settings", icon: "settings" },
];

/** The nav entries worth offering: indexer-only pages are left out when there is no indexer. */
export function visibleNavItems(hasIndexer: boolean): readonly NavItem[] {
  return hasIndexer ? NAV_ITEMS : NAV_ITEMS.filter((item) => !item.needsIndexer);
}

export const DOCS_URL = "https://plimsoll-protocol.gitbook.io/plimsoll-protocol-docs/";

/** True when a nav link points at the current route. */
export function isCurrentPath(href: string, path: string | null | undefined): boolean {
  if (!path) return false;
  if (href === "/") return path === "/";
  return path === href || path.startsWith(href);
}

export const SIDEBAR_COLLAPSED_KEY = "plimsoll:sidebar-collapsed";

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Read the saved desktop sidebar state; false when unset or storage is blocked. */
export function loadSidebarCollapsed(storage?: StorageLike | null): boolean {
  try {
    const s = storage === undefined ? defaultStorage() : storage;
    return s?.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Save the desktop sidebar state; storage errors are ignored. */
export function saveSidebarCollapsed(collapsed: boolean, storage?: StorageLike | null): void {
  try {
    const s = storage === undefined ? defaultStorage() : storage;
    s?.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage can be full or blocked; the toggle still works for this page.
  }
}
