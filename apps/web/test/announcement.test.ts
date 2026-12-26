import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnouncementBanner } from "../components/AnnouncementBanner";
import {
  announcementClass,
  announcementId,
  announcementStorageKey,
  parseAnnouncement,
  parseAnnouncementVariant,
  readAnnouncementDismissed,
  writeAnnouncementDismissed,
  type AnnouncementStorage,
} from "../lib/announcement";

const memory = (): AnnouncementStorage & { entries: Map<string, string> } => {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
  };
};

describe("parseAnnouncementVariant", () => {
  it("accepts known names and aliases, falling back to info", () => {
    expect(parseAnnouncementVariant("info")).toBe("info");
    expect(parseAnnouncementVariant(" WARNING ")).toBe("warning");
    expect(parseAnnouncementVariant("warn")).toBe("warning");
    expect(parseAnnouncementVariant("critical")).toBe("critical");
    expect(parseAnnouncementVariant("bad")).toBe("critical");
    expect(parseAnnouncementVariant("unknown")).toBe("info");
    expect(parseAnnouncementVariant(null)).toBe("info");
  });

  it("maps variants to existing notice classes", () => {
    expect(announcementClass("info")).toBe("notice-info");
    expect(announcementClass("warning")).toBe("notice-warn");
    expect(announcementClass("critical")).toBe("notice-bad");
  });
});

describe("parseAnnouncement", () => {
  it("returns null when the message is empty", () => {
    expect(parseAnnouncement({})).toBeNull();
    expect(parseAnnouncement({ message: "   " })).toBeNull();
  });

  it("trims the message and keeps a safe link and label", () => {
    const a = parseAnnouncement({
      message: "  Network upgrade tonight  ",
      variant: "warning",
      href: " https://example.com/notice ",
      linkLabel: " Details ",
    });
    expect(a).toMatchObject({
      message: "Network upgrade tonight",
      variant: "warning",
      href: "https://example.com/notice",
      linkLabel: "Details",
    });
    expect(a?.id).toBe(announcementId("Network upgrade tonight", "https://example.com/notice"));
  });

  it("drops a link that is not http(s)", () => {
    const a = parseAnnouncement({
      message: "Hello",
      href: "javascript:alert(1)",
      linkLabel: "Click",
    });
    expect(a?.href).toBeUndefined();
  });

  it("gives an edited message a new id", () => {
    expect(announcementId("First")).not.toBe(announcementId("Second"));
  });
});

describe("dismissed state", () => {
  it("round-trips per announcement id", () => {
    const store = memory();
    expect(readAnnouncementDismissed(store, "abc")).toBe(false);
    writeAnnouncementDismissed(store, "abc");
    expect(store.entries.get(announcementStorageKey("abc"))).toBe("1");
    expect(readAnnouncementDismissed(store, "abc")).toBe(true);
    expect(readAnnouncementDismissed(store, "other")).toBe(false);
  });

  it("survives missing, blocked or corrupt storage", () => {
    expect(readAnnouncementDismissed(null, "abc")).toBe(false);
    expect(() => writeAnnouncementDismissed(undefined, "abc")).not.toThrow();
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readAnnouncementDismissed(blocked, "abc")).toBe(false);
    expect(() => writeAnnouncementDismissed(blocked, "abc")).not.toThrow();
  });
});

describe("AnnouncementBanner", () => {
  it("renders the message, role, safe link and dismiss button", () => {
    const a = parseAnnouncement({
      message: "Maintenance at 20:00 UTC",
      variant: "critical",
      href: "https://example.com/status",
      linkLabel: "Status page",
    });
    const html = renderToStaticMarkup(createElement(AnnouncementBanner, { announcement: a }));
    expect(html).toContain("Maintenance at 20:00 UTC");
    expect(html).toContain('role="alert"');
    expect(html).toContain('href="https://example.com/status"');
    expect(html).toContain("Status page");
    expect(html).toContain('aria-label="Dismiss announcement"');
    expect(html).toContain('data-variant="critical"');
  });

  it("renders nothing when there is no announcement", () => {
    expect(renderToStaticMarkup(createElement(AnnouncementBanner, { announcement: null }))).toBe(
      "",
    );
  });

  it("renders plain text and escapes markup", () => {
    const a = parseAnnouncement({ message: "<b>not html</b>" });
    const html = renderToStaticMarkup(createElement(AnnouncementBanner, { announcement: a }));
    expect(html).toContain("&lt;b&gt;not html&lt;/b&gt;");
    expect(html).not.toContain("<b>not html</b>");
  });
});
