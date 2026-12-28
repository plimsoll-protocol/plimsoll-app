import {
  DEFAULT_MAX_AGE_SECONDS,
  DEFAULT_MIN_BPS,
  bpsToPercent,
  coverageStatus,
  formatUnits,
  tierLabel,
  type CoverageStatus,
} from "@plimsoll/sdk";
import type { AssetView } from "./data";
import { SITE_DESCRIPTION, SITE_TITLE, publicUrl } from "./site";

export type JsonLdObject = Record<string, unknown>;

/**
 * Serialises a JSON-LD object for an inline <script type="application/ld+json">.
 * `<` is escaped so a value can never close the script element, and the
 * line/paragraph separators are escaped for older JavaScript parsers.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Public URL of an asset's detail page, including the network query. */
export function assetPageUrl(sac: string): string {
  return `${publicUrl("asset/")}?sac=${encodeURIComponent(sac)}`;
}

const STATUS_LABELS: Record<CoverageStatus, string> = {
  covered: "Fully backed",
  under: "Under-backed",
  stale: "Report stale",
  unknown: "No data",
};

function coverageStatusFor(asset: AssetView, now: number): CoverageStatus {
  const c = asset.coverage;
  if (!c) return "unknown";
  return coverageStatus(c.bps, {
    report: now - c.reportAsOf,
    supply: now - c.supplyPostedAt,
  });
}

function property(name: string, value: string, unitText?: string): JsonLdObject {
  return {
    "@type": "PropertyValue",
    name,
    value,
    ...(unitText ? { unitText } : {}),
  };
}

/**
 * The schema.org FinancialProduct body for one asset's coverage reading.
 * Amounts stay as exact decimal strings (bigint converted with formatUnits),
 * and the ratio is the display percentage, never a JavaScript float.
 */
function coverageProduct(asset: AssetView, now: number, url: string): JsonLdObject {
  const c = asset.coverage;
  const status = coverageStatusFor(asset, now);
  const report = c ? asset.reports[c.tier] : undefined;
  const properties: JsonLdObject[] = [
    property("Coverage status", STATUS_LABELS[status]),
    property("Minimum coverage threshold", `${bpsToPercent(DEFAULT_MIN_BPS) ?? "100.00%"}`),
    property("Maximum reading age", `${DEFAULT_MAX_AGE_SECONDS} seconds`),
  ];

  if (c) {
    properties.push(
      property("Coverage ratio", bpsToPercent(c.bps) ?? "No supply"),
      property("Coverage ratio in basis points", String(c.bps)),
      property("Circulating supply", formatUnits(c.supply), asset.code),
      property("Reserves", formatUnits(c.reserves), asset.code),
      property("Report tier", `${c.tier} (${tierLabel(c.tier)})`),
      property("Report as of", new Date(c.reportAsOf * 1000).toISOString()),
      property("Supply posted at", new Date(c.supplyPostedAt * 1000).toISOString()),
    );
  }

  const publisher: JsonLdObject = {
    "@type": "Organization",
    name: "Plimsoll",
    url: publicUrl("/"),
  };
  const issuer: JsonLdObject = {
    "@type": "Organization",
    name: asset.toml?.org_name ?? asset.issuer,
    identifier: asset.issuer,
  };

  const latest = c
    ? Math.max(
        c.reportAsOf,
        c.supplyPostedAt,
        ...Object.values(asset.reports).map((r) => r?.postedAt ?? 0),
      )
    : undefined;

  return {
    "@type": "FinancialProduct",
    "@id": `${url}#coverage`,
    name: `${asset.code} reserve coverage`,
    alternateName: `${asset.code} on ${asset.toml?.home_domain ?? "Stellar"}`,
    identifier: asset.sac,
    url,
    category: "Stellar-issued asset reserve coverage",
    description: c
      ? `${asset.code} has reserves equal to ${bpsToPercent(c.bps) ?? "no supply"} of circulating supply, reported at ${tierLabel(c.tier)} tier (${STATUS_LABELS[status]}).`
      : `${asset.code} has no usable reserve coverage reading yet.`,
    issuer,
    publisher,
    additionalProperty: properties,
    ...(report
      ? {
          provider: {
            "@type": "Organization",
            name: "Reserve report signer",
            identifier: report.reporter,
          },
        }
      : {}),
    ...(latest ? { dateModified: new Date(latest * 1000).toISOString() } : {}),
  };
}

export interface CoverageJsonLdOptions {
  /** Unix seconds used to classify freshness. Defaults to the current time. */
  now?: number;
  /** Public URL of the asset page. Defaults to assetPageUrl(asset.sac). */
  url?: string;
}

/** JSON-LD document for one asset's coverage information. */
export function coverageJsonLd(
  asset: AssetView,
  {
    now = Math.floor(Date.now() / 1000),
    url = assetPageUrl(asset.sac),
  }: CoverageJsonLdOptions = {},
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    ...coverageProduct(asset, now, url),
  };
}

/** JSON-LD ItemList of the assets shown on the dashboard. */
export function assetListJsonLd(
  assets: readonly AssetView[],
  { now = Math.floor(Date.now() / 1000) }: { now?: number } = {},
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Plimsoll listed assets",
    description: SITE_DESCRIPTION,
    url: publicUrl("/"),
    numberOfItems: assets.length,
    itemListElement: assets.map((asset, index) => {
      const url = assetPageUrl(asset.sac);
      const c = asset.coverage;
      return {
        "@type": "ListItem",
        position: index + 1,
        url,
        name: asset.code,
        description: c
          ? `${asset.code}: ${bpsToPercent(c.bps) ?? "no supply"} backed, ${STATUS_LABELS[coverageStatusFor(asset, now)]}.`
          : `${asset.code}: no reserve coverage reading yet.`,
        item: coverageProduct(asset, now, url),
      };
    }),
  };
}

/** Static WebSite + Organization JSON-LD used in the root layout. */
export function siteJsonLd(): JsonLdObject {
  const siteUrl = publicUrl("/");
  const websiteId = `${siteUrl}#website`;
  const organizationId = `${siteUrl}#organization`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": websiteId,
        name: "Plimsoll",
        alternateName: SITE_TITLE,
        description: SITE_DESCRIPTION,
        url: siteUrl,
        inLanguage: "en-GB",
        publisher: { "@id": organizationId },
      },
      {
        "@type": "Organization",
        "@id": organizationId,
        name: "Plimsoll",
        url: siteUrl,
        description: SITE_DESCRIPTION,
      },
    ],
  };
}
