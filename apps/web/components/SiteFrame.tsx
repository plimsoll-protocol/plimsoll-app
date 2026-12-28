"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { Footer, Header } from "./SiteChrome";
import { PwaRegistration } from "./PwaRegistration";
import { ThemeProvider } from "./ThemeProvider";
import { Toaster } from "./Toaster";

export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const embedded = pathname === "/widget" || pathname === "/widget/";

  if (embedded) {
    return (
      <main id="main-content" className="widget-main" tabIndex={-1}>
        <div className="widget-wrap">{children}</div>
      </main>
    );
  }

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Header />
      <div className="site-shell">
        <Sidebar />
        <div className="site-shell-main">
          <main id="main-content" tabIndex={-1}>
            <div className="wrap">{children}</div>
          </main>
          <Footer />
        </div>
      </div>
    </>
  );
}
