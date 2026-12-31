import type { Metadata, Viewport } from "next";
import { SiteFrame } from "@/components/SiteFrame";
import { config } from "@/lib/config";
import { CSP_TEMPLATE_META, buildCsp } from "@/lib/csp";
import { CHART_PALETTE_SCRIPT } from "@/lib/chart-palette";
import { serializeJsonLd, siteJsonLd } from "@/lib/jsonld";
import { MAINNET_HORIZON } from "@/lib/mainnet";
import { siteMetadata } from "@/lib/metadata";
import { THEME_SCRIPT } from "@/lib/theme";
import { inter } from "./fonts";
import "./globals.css";

export const metadata: Metadata = siteMetadata();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f3ee" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1620" },
  ],
};

// Production only: next dev needs inline and eval scripts for hot reload.
const csp =
  process.env.NODE_ENV === "production"
    ? buildCsp({
        endpoints: [
          config.network.rpcUrl,
          config.network.horizonUrl ?? "",
          config.indexerUrl,
          MAINNET_HORIZON,
        ],
      })
    : null;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script
          id="site-jsonld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(siteJsonLd()) }}
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: CHART_PALETTE_SCRIPT }} />
        {/* Inert: scripts/apply-csp.mjs reads it and inserts the enforced tag. */}
        {csp ? <meta name={CSP_TEMPLATE_META} content={csp} /> : null}
      </head>
      <body>
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
