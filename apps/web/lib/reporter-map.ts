import type { IndexerReporter } from "@plimsoll/sdk";

/** Roles a reporter can hold, as counted on the map. */
export type ReporterRole = IndexerReporter["role"];

/** One country the map plots, with an approximate centroid for its marker. */
export interface CountryInfo {
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  aliases?: readonly string[];
}

/**
 * Country centroids used to place reporters on the map. The list only needs
 * enough detail to show the shape of the distribution; a reporter's country
 * outside this list still appears in the country list, just without a marker.
 */
export const COUNTRIES: readonly CountryInfo[] = [
  { code: "AE", name: "United Arab Emirates", latitude: 23.4, longitude: 53.8 },
  { code: "AR", name: "Argentina", latitude: -38.4, longitude: -63.6 },
  { code: "AT", name: "Austria", latitude: 47.5, longitude: 14.6 },
  { code: "AU", name: "Australia", latitude: -25.3, longitude: 133.8 },
  { code: "BD", name: "Bangladesh", latitude: 23.7, longitude: 90.4 },
  { code: "BE", name: "Belgium", latitude: 50.5, longitude: 4.5 },
  { code: "BR", name: "Brazil", latitude: -14.2, longitude: -51.9 },
  { code: "CA", name: "Canada", latitude: 56.1, longitude: -106.3 },
  { code: "CH", name: "Switzerland", latitude: 46.8, longitude: 8.2 },
  { code: "CL", name: "Chile", latitude: -35.7, longitude: -71.5 },
  { code: "CN", name: "China", latitude: 35.9, longitude: 104.2 },
  { code: "CO", name: "Colombia", latitude: 4.6, longitude: -74.3 },
  { code: "CZ", name: "Czechia", latitude: 49.8, longitude: 15.5, aliases: ["Czech Republic"] },
  { code: "DE", name: "Germany", latitude: 51.2, longitude: 10.5 },
  { code: "DK", name: "Denmark", latitude: 56.3, longitude: 9.5 },
  { code: "EG", name: "Egypt", latitude: 26.8, longitude: 30.8 },
  { code: "ES", name: "Spain", latitude: 40.5, longitude: -3.7 },
  { code: "ET", name: "Ethiopia", latitude: 9.1, longitude: 40.5 },
  { code: "FI", name: "Finland", latitude: 61.9, longitude: 25.7 },
  { code: "FR", name: "France", latitude: 46.6, longitude: 1.9 },
  {
    code: "GB",
    name: "United Kingdom",
    latitude: 54.0,
    longitude: -2.0,
    aliases: ["UK", "Great Britain"],
  },
  { code: "GH", name: "Ghana", latitude: 7.9, longitude: -1.0 },
  { code: "GR", name: "Greece", latitude: 39.1, longitude: 21.8 },
  { code: "HK", name: "Hong Kong", latitude: 22.3, longitude: 114.2 },
  { code: "ID", name: "Indonesia", latitude: -0.8, longitude: 113.9 },
  { code: "IE", name: "Ireland", latitude: 53.4, longitude: -8.2 },
  { code: "IL", name: "Israel", latitude: 31.0, longitude: 34.9 },
  { code: "IN", name: "India", latitude: 20.6, longitude: 79.0 },
  { code: "IT", name: "Italy", latitude: 41.9, longitude: 12.6 },
  { code: "JP", name: "Japan", latitude: 36.2, longitude: 138.3 },
  { code: "KE", name: "Kenya", latitude: 0.0, longitude: 37.9 },
  { code: "KR", name: "South Korea", latitude: 35.9, longitude: 127.8, aliases: ["Korea"] },
  { code: "MA", name: "Morocco", latitude: 31.8, longitude: -7.1 },
  { code: "MX", name: "Mexico", latitude: 23.6, longitude: -102.5 },
  { code: "MY", name: "Malaysia", latitude: 4.2, longitude: 101.9 },
  { code: "NG", name: "Nigeria", latitude: 9.1, longitude: 8.7 },
  { code: "NL", name: "Netherlands", latitude: 52.1, longitude: 5.3 },
  { code: "NO", name: "Norway", latitude: 60.5, longitude: 8.5 },
  { code: "NZ", name: "New Zealand", latitude: -40.9, longitude: 174.9 },
  { code: "PE", name: "Peru", latitude: -9.2, longitude: -75.0 },
  { code: "PH", name: "Philippines", latitude: 12.9, longitude: 121.8 },
  { code: "PK", name: "Pakistan", latitude: 30.4, longitude: 69.3 },
  { code: "PL", name: "Poland", latitude: 51.9, longitude: 19.1 },
  { code: "PT", name: "Portugal", latitude: 39.4, longitude: -8.2 },
  { code: "RU", name: "Russia", latitude: 61.5, longitude: 105.3 },
  { code: "SA", name: "Saudi Arabia", latitude: 23.9, longitude: 45.1 },
  { code: "SE", name: "Sweden", latitude: 60.1, longitude: 18.6 },
  { code: "SG", name: "Singapore", latitude: 1.35, longitude: 103.8 },
  { code: "TH", name: "Thailand", latitude: 15.9, longitude: 100.9 },
  { code: "TR", name: "Turkey", latitude: 39.0, longitude: 35.2 },
  { code: "TW", name: "Taiwan", latitude: 23.7, longitude: 121.0 },
  { code: "TZ", name: "Tanzania", latitude: -6.4, longitude: 34.9 },
  { code: "UA", name: "Ukraine", latitude: 48.4, longitude: 31.2 },
  {
    code: "US",
    name: "United States",
    latitude: 39.8,
    longitude: -98.6,
    aliases: ["USA", "United States of America"],
  },
  { code: "VE", name: "Venezuela", latitude: 6.4, longitude: -66.6 },
  { code: "VN", name: "Vietnam", latitude: 14.1, longitude: 108.3 },
  { code: "ZA", name: "South Africa", latitude: -30.6, longitude: 22.9 },
];

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]));
const BY_NAME = new Map<string, CountryInfo>();
for (const country of COUNTRIES) {
  BY_NAME.set(country.name.toLowerCase(), country);
  for (const alias of country.aliases ?? []) BY_NAME.set(alias.toLowerCase(), country);
}

/** Find a known country from a code or name, case-insensitively. */
export function findCountry(value: string): CountryInfo | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const byCode = BY_CODE.get(trimmed.toUpperCase());
  if (byCode) return byCode;
  return BY_NAME.get(trimmed.toLowerCase()) ?? null;
}

/** A reporter's published country, trimmed, or null when none is usable. */
export function countryOf(reporter: IndexerReporter): string | null {
  const raw = (reporter as { country?: unknown }).country;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

/** Reporters grouped under one country label. */
export interface CountryGroup {
  key: string;
  /** ISO alpha-2 code when the label is a known country, else null. */
  code: string | null;
  name: string;
  count: number;
  roles: Partial<Record<ReporterRole, number>>;
  reporters: IndexerReporter[];
  latitude?: number;
  longitude?: number;
}

export interface ReporterDistribution {
  /** Located countries, most reporters first, then by name. */
  groups: CountryGroup[];
  /** Reporters with no country published. */
  unlocated: IndexerReporter[];
}

/**
 * Group reporters by country. Codes and full names of the same country merge
 * into one group; an unknown non-empty country label is still kept, under its
 * own name. Reporters without a country are returned separately so the page
 * can say how many are unlocated.
 */
export function groupReportersByCountry(list: readonly IndexerReporter[]): ReporterDistribution {
  const groups = new Map<string, CountryGroup>();
  const unlocated: IndexerReporter[] = [];

  for (const reporter of list) {
    const raw = countryOf(reporter);
    if (!raw) {
      unlocated.push(reporter);
      continue;
    }
    const known = findCountry(raw);
    const key = known ? `code:${known.code}` : `label:${raw.toLowerCase()}`;
    const name = known ? known.name : raw;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        code: known?.code ?? null,
        name,
        count: 0,
        roles: {},
        reporters: [],
        ...(known ? { latitude: known.latitude, longitude: known.longitude } : {}),
      };
      groups.set(key, group);
    }
    group.count += 1;
    group.roles[reporter.role] = (group.roles[reporter.role] ?? 0) + 1;
    group.reporters.push(reporter);
  }

  const sorted = [...groups.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
  return { groups: sorted, unlocated };
}

/** Map dimensions used by the SVG plot. */
export const MAP_WIDTH = 640;
export const MAP_HEIGHT = 320;

/** Equirectangular projection from latitude/longitude to SVG coordinates. */
export function projectToMap(
  latitude: number,
  longitude: number,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): { x: number; y: number } {
  const lat = Math.max(-90, Math.min(90, latitude));
  const lon = Math.max(-180, Math.min(180, longitude));
  return {
    x: ((lon + 180) / 360) * width,
    y: ((90 - lat) / 180) * height,
  };
}
