import { describe, it, expect, vi, beforeEach } from "vitest";
import { floorAlert, floorBreachText } from "../lib/coverage-floor";

vi.mock("../lib/watchlist", () => ({
  listWatched: vi.fn(),
}));

import { listWatched } from "../lib/watchlist";

const mockListWatched = vi.mocked(listWatched);

beforeEach(() => {
  mockListWatched.mockReturnValue([]);
});

describe("floorAlert", () => {
  it("returns null when currentBps is undefined", () => {
    expect(floorAlert("CSAC", undefined)).toBeNull();
  });

  it("returns null when asset is not watched", () => {
    mockListWatched.mockReturnValue([]);
    expect(floorAlert("CSAC", 9_000)).toBeNull();
  });

  it("returns null when coverage is at or above threshold", () => {
    mockListWatched.mockReturnValue([
      { sac: "CSAC", code: "PUSD", thresholdBps: 9_000, addedAt: 0 },
    ]);
    expect(floorAlert("CSAC", 9_000)).toBeNull();
    expect(floorAlert("CSAC", 10_000)).toBeNull();
  });

  it("returns alert when coverage is below threshold", () => {
    mockListWatched.mockReturnValue([
      { sac: "CSAC", code: "PUSD", thresholdBps: 9_000, addedAt: 0 },
    ]);
    const alert = floorAlert("CSAC", 8_000);
    expect(alert).not.toBeNull();
    expect(alert?.thresholdBps).toBe(9_000);
    expect(alert?.currentBps).toBe(8_000);
    expect(alert?.breachBps).toBe(1_000);
  });
});

describe("floorBreachText", () => {
  it("formats the breach description", () => {
    const text = floorBreachText({ thresholdBps: 9_000, currentBps: 8_000, breachBps: 1_000 });
    expect(text).toContain("80.00%");
    expect(text).toContain("90.00%");
    expect(text).toContain("10.00 pp");
  });
});
