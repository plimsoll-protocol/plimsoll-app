"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { config } from "@/lib/config";
import {
  DOCS_URL,
  SIDEBAR_COLLAPSED_KEY,
  isCurrentPath,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
  visibleNavItems,
  type NavIconName,
} from "@/lib/nav";

function NavIcon({ name }: { name: NavIconName | "docs" }) {
  const paths: Record<NavIconName | "docs", ReactNode> = {
    assets: (
      <>
        <rect x="3" y="3" width="6" height="6" rx="1" />
        <rect x="11" y="3" width="6" height="6" rx="1" />
        <rect x="3" y="11" width="6" height="6" rx="1" />
        <rect x="11" y="11" width="6" height="6" rx="1" />
      </>
    ),
    reporters: (
      <>
        <circle cx="8" cy="7" r="3" />
        <path d="M2.5 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
        <path d="M14 8.5a2.5 2.5 0 1 0 0-5" />
        <path d="M15.5 12.4c1.3.5 2 1.8 2 3.6" />
      </>
    ),
    mainnet: (
      <>
        <path d="M2 10h3l2.5-5 4 10 2.5-5h4" />
      </>
    ),
    report: (
      <>
        <path d="M5 2.5h7l3 3V17.5H5z" />
        <path d="M12 2.5v3h3" />
        <path d="M10 9.5v4M8 11.5h4" />
      </>
    ),
    list: (
      <>
        <path d="M7 5h10M7 10h10M7 15h10" />
        <circle cx="3.5" cy="5" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="3.5" cy="10" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="3.5" cy="15" r="0.8" fill="currentColor" stroke="none" />
      </>
    ),
    integrate: (
      <>
        <path d="M7 6l-4 4 4 4M13 6l4 4-4 4M11.5 4l-3 12" />
      </>
    ),
    about: (
      <>
        <circle cx="10" cy="10" r="7.5" />
        <path d="M10 9v5" />
        <circle cx="10" cy="6.3" r="0.8" fill="currentColor" stroke="none" />
      </>
    ),
    settings: (
      <>
        <path d="M3 6h6M13 6h4M3 14h4M11 14h6" />
        <circle cx="11" cy="6" r="2" />
        <circle cx="9" cy="14" r="2" />
      </>
    ),
    register: (
      <>
        <circle cx="8" cy="7" r="3" />
        <path d="M2.5 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
        <path d="M14 5.5v5M11.5 8h5" />
      </>
    ),
    analytics: (
      <>
        <path d="M3 16.5V8M8 16.5V4M13 16.5v-6M17.5 16.5v-9" />
      </>
    ),
    group: (
      <>
        <rect x="2.5" y="2.5" width="6" height="6" rx="1" />
        <rect x="11.5" y="2.5" width="6" height="6" rx="1" />
        <rect x="7" y="11.5" width="6" height="6" rx="1" />
        <path d="M5.5 8.5v1.5h9V8.5M10 10v1.5" />
      </>
    ),
    governance: (
      <>
        <path d="M10 2.5v15M4 7h12" />
        <path d="M2.5 12l2.5-5 2.5 5a2.5 2.5 0 0 1-5 0z" />
        <path d="M12.5 12l2.5-5 2.5 5a2.5 2.5 0 0 1-5 0z" />
      </>
    ),
    timeline: (
      <>
        <path d="M3 10h14" />
        <circle cx="5.5" cy="10" r="1.6" />
        <circle cx="10" cy="10" r="1.6" />
        <circle cx="14.5" cy="10" r="1.6" />
        <path d="M5.5 6.5v1.9M10 11.6v1.9M14.5 6.5v1.9" />
      </>
    ),
    stake: (
      <>
        <ellipse cx="10" cy="5" rx="6" ry="2.5" />
        <path d="M4 5v5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V5" />
        <path d="M4 10v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4" />
      </>
    ),
    docs: (
      <>
        <path d="M4 3.5h9l3 3v10H4z" />
        <path d="M13 3.5v3h3" />
        <path d="M9.5 9h4M9.5 12h4" />
      </>
    ),
  };

  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {collapsed ? <path d="M6 3l5 5-5 5" /> : <path d="M10 3L5 8l5 5" />}
    </svg>
  );
}

/**
 * Desktop-only sidebar navigation. Collapsing hides each link's text but keeps
 * the icon, tooltip and accessible name. The choice is saved in localStorage.
 * Below the desktop breakpoint the header navigation is used instead.
 */
export function Sidebar() {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(loadSidebarCollapsed());
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIDEBAR_COLLAPSED_KEY) setCollapsed(event.newValue === "1");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = () => {
    setCollapsed((previous) => {
      const next = !previous;
      saveSidebarCollapsed(next);
      return next;
    });
  };

  return (
    <div className="sidebar" data-collapsed={collapsed ? "true" : "false"}>
      <div className="sidebar-head">
        <button
          type="button"
          className="sidebar-toggle"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-controls="sidebar-nav"
          aria-label={collapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
          title={collapsed ? "Expand navigation" : "Collapse navigation"}
        >
          <CollapseIcon collapsed={collapsed} />
          <span className="sidebar-toggle-label">{collapsed ? "Expand" : "Collapse"}</span>
        </button>
      </div>
      <nav id="sidebar-nav" className="sidebar-nav" aria-label="Sidebar navigation">
        <ul className="sidebar-list">
          {visibleNavItems(Boolean(config.indexerUrl)).map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="sidebar-link"
                aria-current={isCurrentPath(item.href, path) ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
              >
                <NavIcon name={item.icon} />
                <span className="sidebar-label">{item.label}</span>
              </Link>
            </li>
          ))}
          <li>
            <a
              href={DOCS_URL}
              className="sidebar-link"
              target="_blank"
              rel="noreferrer"
              aria-label={collapsed ? "Docs" : undefined}
              title={collapsed ? "Docs" : undefined}
            >
              <NavIcon name="docs" />
              <span className="sidebar-label">Docs</span>
            </a>
          </li>
        </ul>
      </nav>
    </div>
  );
}
