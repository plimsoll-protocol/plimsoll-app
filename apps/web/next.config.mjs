// Static export: the app is plain files and runs on any static host
// (GitHub Pages, Vercel, Netlify). All data is fetched in the browser from
// Soroban RPC and, when configured, the Plimsoll indexer.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: {
    // Static export has no image server, so next/image serves the static files
    // as-is. The remaining settings define the responsive breakpoints and
    // cache lifetime used when an image host or a custom loader is added.
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 640, 768, 1024, 1280, 1600, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  reactStrictMode: true,
  transpilePackages: ["@plimsoll/sdk"],
};

export default nextConfig;
