import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { IndexerReporter } from "@plimsoll/sdk";
import { ReporterMap } from "../components/ReporterMap";
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  countryOf,
  findCountry,
  groupReportersByCountry,
  projectToMap,
} from "../lib/reporter-map";

const reporter = (over: Partial<IndexerReporter> = {}): IndexerReporter => ({
  address: "GA",
  role: "auditor",
  name: "Alice",
  updated_at: "2026-01-02T00:00:00Z",
  ...over,
});

describe("country lookup", () => {
  it("matches codes, names and aliases case-insensitively", () => {
    expect(findCountry("us")?.code).toBe("US");
    expect(findCountry("  United States ")?.code).toBe("US");
    expect(findCountry("USA")?.code).toBe("US");
    expect(findCountry("UK")?.code).toBe("GB");
    expect(findCountry("Atlantis")).toBeNull();
    expect(findCountry("")).toBeNull();
  });

  it("reads a trimmed country and ignores missing or blank values", () => {
    expect(countryOf(reporter({ country: "  NG " }))).toBe("NG");
    expect(countryOf(reporter())).toBeNull();
    expect(countryOf(reporter({ country: "   " }))).toBeNull();
  });
});

describe("groupReportersByCountry", () => {
  it("merges codes and names for the same country and sorts by count", () => {
    const { groups, unlocated } = groupReportersByCountry([
      reporter({ address: "GA", country: "US" }),
      reporter({ address: "GB", country: "United States", role: "transcriber" }),
      reporter({ address: "GC", country: "ng" }),
      reporter({ address: "GD", country: "Nigeria" }),
      reporter({ address: "GE", country: "Nigeria", role: "supply_poster" }),
      reporter({ address: "GF" }),
    ]);

    expect(groups.map((g) => [g.name, g.count])).toEqual([
      ["Nigeria", 3],
      ["United States", 2],
    ]);
    const us = groups[1]!;
    expect(us.code).toBe("US");
    expect(us.latitude).toBeDefined();
    expect(us.roles).toEqual({ auditor: 1, transcriber: 1 });
    expect(unlocated.map((r) => r.address)).toEqual(["GF"]);
  });

  it("keeps an unknown country label without coordinates", () => {
    const { groups } = groupReportersByCountry([
      reporter({ address: "GA", country: "Atlantis" }),
      reporter({ address: "GB", country: "atlantis" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ code: null, name: "Atlantis", count: 2 });
    expect(groups[0]?.latitude).toBeUndefined();
  });

  it("returns an empty distribution for an empty list", () => {
    expect(groupReportersByCountry([])).toEqual({ groups: [], unlocated: [] });
  });
});

describe("projectToMap", () => {
  it("projects the corners and centre of the equirectangular grid", () => {
    expect(projectToMap(90, -180)).toEqual({ x: 0, y: 0 });
    expect(projectToMap(-90, 180)).toEqual({ x: MAP_WIDTH, y: MAP_HEIGHT });
    expect(projectToMap(0, 0)).toEqual({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
  });

  it("clamps out-of-range coordinates to the map", () => {
    expect(projectToMap(200, 400)).toEqual({ x: MAP_WIDTH, y: 0 });
    expect(projectToMap(-200, -400)).toEqual({ x: 0, y: MAP_HEIGHT });
  });
});

describe("ReporterMap", () => {
  it("renders country counts, markers and the unlocated note", () => {
    const html = renderToStaticMarkup(
      createElement(ReporterMap, {
        reporters: [
          reporter({ address: "GA", country: "US" }),
          reporter({ address: "GB", country: "GB", role: "transcriber" }),
          reporter({ address: "GC" }),
        ],
      }),
    );
    expect(html).toContain("Geographic distribution");
    expect(html).toContain("United States");
    expect(html).toContain("United Kingdom");
    expect(html).toContain("1 reporter has");
    expect(html).toContain("reporter-map-marker");
    expect(html).toContain('role="img"');
  });

  it("explains the empty state when no reporter has a country", () => {
    const html = renderToStaticMarkup(
      createElement(ReporterMap, { reporters: [reporter(), reporter({ address: "GB" })] }),
    );
    expect(html).toContain("No reporter has published a country yet.");
  });
});
