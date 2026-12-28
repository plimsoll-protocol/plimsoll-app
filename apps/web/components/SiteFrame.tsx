"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { config } from "../lib/config";
import { AnnouncementBanner } from "./AnnouncementBanner";
import { BackToTop } from "./BackToTop";
import { CookieConsentBanner } from "./CookieConsentBanner";
import { HeaderSummaryProvider } from "./HeaderSummary";
import { OfflineBanner } from "./OfflineBanner";
import { PwaRegistration } from "./PwaRegistration";
import { Sidebar } from "./Sidebar";
import { Footer, Header } from "./SiteChrome";
import { ThemeProvider } from "./ThemeProvider";
import { Toaster } from "./Toaster";

export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const embedded = pathname === "/widget" || pathname === "/widget/";

  // The widget is embedded in third-party pages, so it gets no chrome: no
  // header, sidebar, banners or footer. It still sits inside the providers,
  // because the theme and the toaster are what the embedded view reads.
  if (embedded) {
    return (
      <HeaderSummaryProvider>
        <ThemeProvider>
          <main id="main-content" className="widget-main" tabIndex={-1}>
            <div className="widget-wrap">{children}</div>
          </main>
        </ThemeProvider>
      </HeaderSummaryProvider>
    );
  }

  return (
    <HeaderSummaryProvider>
      <ThemeProvider>
        <OfflineBanner />
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <Header />
        <AnnouncementBanner announcement={config.announcement} />
        <div className="site-shell">
          <Sidebar />
          <div className="site-shell-main">
            <main id="main-content" tabIndex={-1}>
              <div key={pathname} className="wrap page-transition">
                {children}
              </div>
            </main>
            <Footer />
          </div>
        </div>
        <CookieConsentBanner />
        <BackToTop />
        <Toaster />
        <PwaRegistration />
      </ThemeProvider>
    </HeaderSummaryProvider>
  );
}
