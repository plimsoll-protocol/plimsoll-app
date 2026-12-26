"use client";

import { useEffect, useState } from "react";
import { EXTERNAL_REL } from "@/lib/config";
import {
  announcementClass,
  readAnnouncementDismissed,
  writeAnnouncementDismissed,
  type Announcement,
} from "@/lib/announcement";

/**
 * Protocol-wide message banner shown under the site header. Dismissal is
 * remembered in localStorage per message, so an edited message appears again.
 * The message is rendered as plain text, never as HTML.
 */
export function AnnouncementBanner({ announcement }: { announcement?: Announcement | null }) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!announcement) return;
    const storage = typeof window === "undefined" ? null : window.localStorage;
    setDismissed(readAnnouncementDismissed(storage, announcement.id));
  }, [announcement]);

  if (!announcement || dismissed) return null;

  const role = announcement.variant === "critical" ? "alert" : "status";

  const dismiss = () => {
    const storage = typeof window === "undefined" ? null : window.localStorage;
    writeAnnouncementDismissed(storage, announcement.id, true);
    setDismissed(true);
  };

  return (
    <aside
      className={`announcement notice ${announcementClass(announcement.variant)}`}
      role={role}
      aria-label="Protocol announcement"
      data-testid="announcement-banner"
      data-variant={announcement.variant}
    >
      <div className="wrap announcement-inner">
        <p className="announcement-message">{announcement.message}</p>
        {announcement.href ? (
          <a href={announcement.href} target="_blank" rel={EXTERNAL_REL}>
            {announcement.linkLabel || "Read more"}
          </a>
        ) : null}
        <button
          type="button"
          className="secondary announcement-dismiss"
          onClick={dismiss}
          aria-label="Dismiss announcement"
        >
          Dismiss
        </button>
      </div>
    </aside>
  );
}
