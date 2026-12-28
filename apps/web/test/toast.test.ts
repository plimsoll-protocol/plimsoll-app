import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TOASTS, ToastStore } from "../lib/toast";

describe("ToastStore", () => {
  let store: ToastStore;

  beforeEach(() => {
    vi.useFakeTimers();
    store = new ToastStore();
  });

  afterEach(() => {
    store.destroy();
    vi.useRealTimers();
  });

  it("adds a toast and notifies subscribers", () => {
    const listener = vi.fn();
    store.subscribe(listener);

    const id = store.show({ kind: "info", title: "Waiting for your signature…" });

    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.id).toBe(id);
    expect(store.getSnapshot()[0]?.kind).toBe("info");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("replaces a toast that reuses the same key", () => {
    const first = store.show({ kind: "pending", title: "Post report", key: "post-report" });
    const second = store.show({
      kind: "pending",
      title: "Post report",
      message: "Submitting…",
      key: "post-report",
    });

    expect(second).toBe(first);
    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.message).toBe("Submitting…");
  });

  it("dismisses a success toast after six seconds", () => {
    store.show({ kind: "success", title: "Asset listed" });

    vi.advanceTimersByTime(5_999);
    expect(store.getSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("keeps an error toast longer than a success toast", () => {
    store.show({ kind: "error", title: "Listing failed" });

    vi.advanceTimersByTime(6_000);
    expect(store.getSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(4_000);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("keeps a pending toast until the flow finishes", () => {
    store.show({ kind: "pending", title: "Deploy asset contract" });

    vi.advanceTimersByTime(600_000);
    expect(store.getSnapshot()).toHaveLength(1);
  });

  it("holds the remaining time while paused", () => {
    store.show({ kind: "success", title: "Stake updated" });
    vi.advanceTimersByTime(4_000);

    store.pause();
    vi.advanceTimersByTime(60_000);
    expect(store.getSnapshot()).toHaveLength(1);

    store.resume();
    vi.advanceTimersByTime(1_999);
    expect(store.getSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("resets the timer when a pending toast becomes a success", () => {
    const id = store.show({ kind: "pending", title: "Post report" });
    vi.advanceTimersByTime(600_000);
    expect(store.getSnapshot()).toHaveLength(1);

    expect(store.update(id, { kind: "success", title: "Reserve report posted" })).toBe(true);
    expect(store.getSnapshot()[0]?.kind).toBe("success");

    vi.advanceTimersByTime(6_000);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("reports an update to an unknown toast", () => {
    expect(store.update("missing", { title: "Nope" })).toBe(false);
  });

  it("removes a dismissed toast", () => {
    const id = store.show({ kind: "pending", title: "List asset" });
    store.dismiss(id);

    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("caps the stack and drops the oldest resolved toast", () => {
    const ids: string[] = [];
    for (let index = 0; index < MAX_TOASTS + 1; index += 1) {
      ids.push(store.show({ kind: "info", title: `Toast ${index}` }));
    }

    const snapshot = store.getSnapshot();
    expect(snapshot).toHaveLength(MAX_TOASTS);
    expect(snapshot.some((toast) => toast.id === ids[0])).toBe(false);
  });

  it("never drops a pending toast while resolved toasts can make room", () => {
    const pending = store.show({ kind: "pending", title: "Confirming" });
    for (let index = 0; index < MAX_TOASTS; index += 1) {
      store.show({ kind: "info", title: `Toast ${index}` });
    }

    const snapshot = store.getSnapshot();
    expect(snapshot).toHaveLength(MAX_TOASTS);
    expect(snapshot.some((toast) => toast.id === pending)).toBe(true);
  });

  it("starts the server snapshot empty", () => {
    store.show({ kind: "info", title: "Not on the server" });
    expect(store.getServerSnapshot()).toHaveLength(0);
  });
});
