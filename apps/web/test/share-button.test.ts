import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ShareButton, shareAnnouncement, shareOrCopy } from "../components/ShareButton";

const data = {
  title: "PUSD coverage",
  text: "PUSD reserve coverage",
  url: "https://plimsoll.example/asset/?sac=C",
};

describe("shareOrCopy", () => {
  it("uses the native Web Share API when available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    await expect(shareOrCopy(data, { nav: { share }, clipboard })).resolves.toBe("shared");
    expect(share).toHaveBeenCalledExactlyOnceWith(data);
    expect(clipboard.writeText).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard when the browser has no Web Share API", async () => {
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    await expect(shareOrCopy(data, { nav: {}, clipboard })).resolves.toBe("copied");
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(data.url);
  });

  it("falls back to the clipboard when share fails for a non-cancel reason", async () => {
    const share = vi.fn().mockRejectedValue(new Error("not allowed"));
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    await expect(shareOrCopy(data, { nav: { share }, clipboard })).resolves.toBe("copied");
  });

  it("reports cancellation without copying", async () => {
    const abort = new Error("cancelled");
    abort.name = "AbortError";
    const share = vi.fn().mockRejectedValue(abort);
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    await expect(shareOrCopy(data, { nav: { share }, clipboard })).resolves.toBe("cancelled");
    expect(clipboard.writeText).not.toHaveBeenCalled();
  });

  it("reports failure when both share and clipboard fail", async () => {
    const share = vi.fn().mockRejectedValue(new Error("denied"));
    const clipboard = { writeText: vi.fn().mockRejectedValue(new Error("denied")) };
    await expect(shareOrCopy(data, { nav: { share }, clipboard })).resolves.toBe("failed");
  });
});

describe("shareAnnouncement", () => {
  it("announces each outcome plainly", () => {
    expect(shareAnnouncement("shared")).toBe("Shared");
    expect(shareAnnouncement("copied")).toBe("Link copied");
    expect(shareAnnouncement("cancelled")).toBe("");
    expect(shareAnnouncement("failed")).toBe("Could not copy link");
  });
});

describe("ShareButton", () => {
  it("renders a keyboard-operable button with a live region", () => {
    const html = renderToStaticMarkup(
      createElement(ShareButton, { title: "PUSD coverage", label: "Share snapshot" }),
    );
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="Share snapshot"');
    expect(html).toContain("Share snapshot</button>");
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("<svg");
  });
});
