import { safeHref } from "./safe-href";

/** Severity of a protocol-wide message. */
export type AnnouncementVariant = "info" | "warning" | "critical";

export const ANNOUNCEMENT_VARIANTS: readonly AnnouncementVariant[] = [
  "info",
  "warning",
  "critical",
];

export interface Announcement {
  /** Stable id for remembering that this message was dismissed. */
  id: string;
  message: string;
  variant: AnnouncementVariant;
  /** Optional http(s) link, already checked to be safe. */
  href?: string;
  /** Text for the optional link. */
  linkLabel?: string;
}

/** Accepts friendly aliases such as "warn" and "bad"; defaults to info. */
export function parseAnnouncementVariant(value: string | null | undefined): AnnouncementVariant {
  switch (value?.trim().toLowerCase()) {
    case "warning":
    case "warn":
      return "warning";
    case "critical":
    case "danger":
    case "error":
    case "bad":
      return "critical";
    default:
      return "info";
  }
}

/** The CSS notice class for a variant. */
export function announcementClass(variant: AnnouncementVariant): string {
  switch (variant) {
    case "warning":
      return "notice-warn";
    case "critical":
      return "notice-bad";
    default:
      return "notice-info";
  }
}

/** FNV-1a hash of the message and link, so an edited message is a new banner. */
export function announcementId(message: string, href?: string): string {
  const input = `${message}\u0000${href ?? ""}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export interface AnnouncementInput {
  message?: string | null;
  variant?: string | null;
  href?: string | null;
  linkLabel?: string | null;
}

/**
 * Build an announcement from configuration, or null when no message is set.
 * The link only survives if it is http(s), and the label is trimmed.
 */
export function parseAnnouncement(input: AnnouncementInput): Announcement | null {
  const message = (input.message ?? "").trim();
  if (!message) return null;
  const variant = parseAnnouncementVariant(input.variant);
  const href = safeHref(input.href);
  const linkLabel = (input.linkLabel ?? "").trim();
  return {
    id: announcementId(message, href),
    message,
    variant,
    ...(href ? { href } : {}),
    ...(linkLabel ? { linkLabel } : {}),
  };
}

/** localStorage key for one announcement's dismissed state. */
export function announcementStorageKey(id: string): string {
  return `plimsoll:announcement:${id}`;
}

/** The slice of localStorage the banner needs, so tests can pass a fake. */
export type AnnouncementStorage = Pick<Storage, "getItem" | "setItem">;

/** True when this announcement was dismissed; storage failures mean not dismissed. */
export function readAnnouncementDismissed(
  storage: AnnouncementStorage | null | undefined,
  id: string,
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(announcementStorageKey(id)) === "1";
  } catch {
    return false;
  }
}

/** Persist the dismissed state; blocked or full storage is not an error. */
export function writeAnnouncementDismissed(
  storage: AnnouncementStorage | null | undefined,
  id: string,
  dismissed = true,
): void {
  if (!storage) return;
  try {
    if (dismissed) storage.setItem(announcementStorageKey(id), "1");
  } catch {
    // A blocked or full localStorage must not stop the banner working.
  }
}
