import { describe, it, expect, beforeEach, vi } from "vitest";

const store: Record<string, string> = {};
const localStorageMock = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => {
    store[key] = value;
  },
  removeItem: (key: string) => {
    delete store[key];
  },
  clear: () => {
    for (const key of Object.keys(store)) delete store[key];
  },
  get length() {
    return Object.keys(store).length;
  },
  key: (i: number) => Object.keys(store)[i] ?? null,
};

vi.stubGlobal("localStorage", localStorageMock);

import {
  listSubscriptions,
  isSubscribed,
  addSubscription,
  removeSubscription,
  feeText,
  BASE_FEE_STROOPS,
} from "../lib/watcher-subscription";

beforeEach(() => {
  localStorageMock.clear();
});

describe("listSubscriptions", () => {
  it("returns empty array when no subscriptions", () => {
    expect(listSubscriptions()).toEqual([]);
  });
});

describe("addSubscription / isSubscribed", () => {
  it("adds a subscription", () => {
    addSubscription("CSAC1");
    expect(isSubscribed("CSAC1")).toBe(true);
    expect(isSubscribed("CSAC2")).toBe(false);
  });

  it("does not duplicate subscriptions", () => {
    addSubscription("CSAC1");
    addSubscription("CSAC1");
    expect(listSubscriptions().filter((s) => s.sac === "CSAC1")).toHaveLength(1);
  });
});

describe("removeSubscription", () => {
  it("removes an existing subscription", () => {
    addSubscription("CSAC1");
    removeSubscription("CSAC1");
    expect(isSubscribed("CSAC1")).toBe(false);
  });

  it("is a no-op for non-existent subscription", () => {
    removeSubscription("NOSAC");
    expect(listSubscriptions()).toHaveLength(0);
  });
});

describe("feeText", () => {
  it("returns default fee text", () => {
    expect(feeText()).toBe(`${BASE_FEE_STROOPS} stroops base fee`);
  });

  it("accepts custom stroops", () => {
    expect(feeText(500)).toBe("500 stroops base fee");
  });
});
