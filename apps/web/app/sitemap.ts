import type { MetadataRoute } from "next";
import { config } from "@/lib/config";
import { buildSitemap, fetchIndexedAssets } from "@/lib/sitemap";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const assets = await fetchIndexedAssets(config.indexerUrl);
  return buildSitemap(assets);
}
