import type { MetadataRoute } from "next";
import { IndexerClient } from "@plimsoll/sdk";
import { PUBLIC_ROUTES, publicUrl } from "./site";

/** What the sitemap needs from an indexed asset. */
export interface SitemapAsset {
  sac: string;
  listed_at?: string;
}

/** The fixed public routes, in their documented order. */
export function staticEntries(): MetadataRoute.Sitemap {
  return PUBLIC_ROUTES.map((route) => ({
    url: publicUrl(route),
    changeFrequency: "weekly",
    priority: route === "/" ? 1 : 0.6,
  }));
}

/**
 * One entry per indexed asset, using the asset page's `sac` query parameter.
 * Duplicate or blank addresses are skipped, and an unparseable `listed_at`
 * is left off rather than written as an invalid date.
 */
export function assetEntries(assets: readonly SitemapAsset[]): MetadataRoute.Sitemap {
  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [];
  for (const asset of assets) {
    const sac = asset.sac?.trim();
    if (!sac || seen.has(sac)) continue;
    seen.add(sac);
    let lastModified: Date | undefined;
    if (asset.listed_at) {
      const ms = Date.parse(asset.listed_at);
      if (!Number.isNaN(ms)) lastModified = new Date(ms);
    }
    entries.push({
      url: publicUrl(`/asset/?sac=${encodeURIComponent(sac)}`),
      changeFrequency: "weekly",
      priority: 0.7,
      ...(lastModified ? { lastModified } : {}),
    });
  }
  return entries.sort((a, b) => String(a.url).localeCompare(String(b.url)));
}

/** Static routes followed by one entry per indexed asset. */
export function buildSitemap(assets: readonly SitemapAsset[] = []): MetadataRoute.Sitemap {
  return [...staticEntries(), ...assetEntries(assets)];
}

/**
 * Read every indexed asset at build time so the static sitemap lists their
 * pages. A missing, slow or failing indexer yields no asset entries: the
 * build still produces a valid sitemap with the static routes.
 */
export async function fetchIndexedAssets(
  indexerUrl: string,
  timeoutMs = 4_000,
): Promise<SitemapAsset[]> {
  if (!indexerUrl) return [];
  try {
    const client = new IndexerClient(indexerUrl, fetch, timeoutMs);
    const assets = await client.listAssets();
    return assets.map((asset) => ({ sac: asset.sac, listed_at: asset.listed_at }));
  } catch {
    return [];
  }
}
