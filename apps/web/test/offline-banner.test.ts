import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OfflineBanner, OfflineNotice } from "../components/OfflineBanner";
import {
  OFFLINE_MESSAGE,
  isOnline,
  subscribeNetworkStatus,
  type NetworkStatusSource,
} from "../lib/network-status";

class FakeNetwork extends EventTarget implements NetworkStatusSource {
  onLine = true;

  goOffline(): void {
    this.onLine = false;
    this.dispatchEvent(new Event("offline"));
  }

  goOnline(): void {
    this.onLine = true;
    this.dispatchEvent(new Event("online"));
  }
}

describe("isOnline", () => {
  it("treats a missing source and a browser without onLine as online", () => {
    expect(isOnline(undefined)).toBe(true);
    expect(isOnline({ onLine: true })).toBe(true);
    expect(isOnline({ onLine: false })).toBe(false);
  });
});

describe("subscribeNetworkStatus", () => {
  it("reports the current state immediately and follows both events", () => {
    const network = new FakeNetwork();
    const onChange = vi.fn();
    const unsubscribe = subscribeNetworkStatus(network, onChange);

    expect(onChange).toHaveBeenLastCalledWith(true);
    network.goOffline();
    expect(onChange).toHaveBeenLastCalledWith(false);
    network.goOnline();
    expect(onChange).toHaveBeenLastCalledWith(true);

    unsubscribe();
    network.goOffline();
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("does nothing when there is no browser source", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeNetworkStatus(undefined, onChange);
    expect(onChange).not.toHaveBeenCalled();
    expect(() => unsubscribe()).not.toThrow();
  });
});

describe("OfflineNotice", () => {
  it("renders nothing while online", () => {
    expect(renderToStaticMarkup(createElement(OfflineNotice, { online: true }))).toBe("");
  });

  it("shows a polite status banner with a clear message while offline", () => {
    const html = renderToStaticMarkup(createElement(OfflineNotice, { online: false }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('class="offline-banner"');
    expect(html).toContain(OFFLINE_MESSAGE);
    expect(html).toContain('aria-hidden="true"');
  });
});

describe("OfflineBanner on the server", () => {
  it("renders no banner before the browser reports a connection state", () => {
    expect(renderToStaticMarkup(createElement(OfflineBanner))).toBe("");
  });
});
