"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { HeaderSummaryProvider } from "./HeaderSummary";
import { config } from "../lib/config";
import { AnnouncementBanner } from "./AnnouncementBanner";
import { CookieConsentBanner } from "./CookieConsentBanner";
import { BackToTop } from "./BackToTop";
import { OfflineBanner } from "./OfflineBanner";
import { Footer, Header } from "./SiteChrome";
import { PwaRegistration } from "./PwaRegistration";
import { ThemeProvider } from "./ThemeProvider";
import { Toaster } from "./Toaster";

export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const embedded = pathname === "/widget" || pathname === "/widget/";

  return (
    <HeaderSummaryProvider>
      <ThemeProvider>
        <OfflineBanner />
        {!embedded ? (
          <>
            <a href="#main-content" className="skip-link">
              Skip to main content
            </a>
            <Header />
            <AnnouncementBanner announcement={config.announcement} />
          </>
        ) : null}
        <main id="main-content" className={embedded ? "widget-main" : undefined} tabIndex={-1}>
          <div key={pathname} className={embedded ? "widget-wrap" : "wrap page-transition"}>
            {children}
          </div>
        </main>
        {!embedded ? <Footer /> : null}
        {!embedded ? <CookieConsentBanner /> : null}
        {!embedded ? <BackToTop /> : null}
        {!embedded ? <Toaster /> : null}
        {!embedded ? <PwaRegistration /> : null}
      </ThemeProvider>
    </HeaderSummaryProvider>
  );
}
