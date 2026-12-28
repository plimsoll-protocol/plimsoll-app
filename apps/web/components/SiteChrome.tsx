"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PROTOCOL_VERSION, ago } from "@plimsoll/sdk";
import { assetFromSearch } from "@/lib/asset-query";
import { config, explorer } from "@/lib/config";
import { loadIndexerStatus, type IndexerStatus } from "@/lib/data";
import { handleGlobalShortcut } from "@/lib/keyboard-shortcuts";
import { RPC_POLL_MS, loadRpcStatus, rpcStatusLabel, type RpcStatus } from "@/lib/rpc-status";
import { useHeaderSummary } from "./HeaderSummary";
import { SearchPalette } from "./SearchPalette";
import { ShortcutDialog } from "./ShortcutDialog";
import { ThemeToggle } from "./ThemeToggle";
import { useTheme } from "./ThemeProvider";
import { PlimsollMark } from "./ui";

const NAV = [
  { href: "/", label: "Assets" },
  { href: "/reporters/", label: "Reporters" },
  { href: "/reporters/register/", label: "Register reporter" },
  { href: "/mainnet/", label: "Mainnet watch" },
  { href: "/analytics/", label: "Analytics" },
  { href: "/group/", label: "Groups" },
  { href: "/governance/", label: "Governance" },
  { href: "/timeline/", label: "Timeline" },
  { href: "/report/", label: "Post a report" },
  { href: "/list/", label: "List an asset" },
  { href: "/stake/", label: "Reporter stake" },
  { href: "/integrate/", label: "Integrate" },
  { href: "/about/", label: "How it works" },
  { href: "/settings/", label: "Alert settings" },
];

const DOCS_URL = "https://plimsoll-protocol.gitbook.io/plimsoll-protocol-docs/";

export function Header() {
  const path = usePathname();
  const router = useRouter();
  const headerSummary = useHeaderSummary();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [searchError, setSearchError] = useState("");
  const [prevPath, setPrevPath] = useState(path);
  const button = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const shortcutsDialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const { resolvedTheme, setTheme } = useTheme();
  // The key handler is registered once, so it reads the current theme through a ref.
  const themeRef = useRef({ resolvedTheme, setTheme });
  useEffect(() => {
    themeRef.current = { resolvedTheme, setTheme };
  }, [resolvedTheme, setTheme]);

  const openShortcuts = () => {
    const active = document.activeElement;
    returnFocus.current = active instanceof HTMLElement ? active : null;
    setShortcutsOpen(true);
  };

  const closeShortcuts = () => {
    if (shortcutsDialog.current?.open) shortcutsDialog.current.close();
    setShortcutsOpen(false);
    if (returnFocus.current?.isConnected) returnFocus.current.focus();
  };

  const searchAsset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = searchValue.trim();
    const params = new URLSearchParams();
    params.set(value.includes(":") ? "asset" : "sac", value);
    const result = assetFromSearch(`?${params}`, config.network.networkPassphrase);
    if (!result.ok) {
      setSearchError(result.error);
      return;
    }
    setSearchError("");
    router.push(`/asset/?sac=${encodeURIComponent(result.sac)}`);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      handleGlobalShortcut(event, {
        focusSearch: () => search.current?.focus(),
        toggleTheme: () => {
          const current = themeRef.current;
          current.setTheme(current.resolvedTheme === "dark" ? "light" : "dark");
        },
        refresh: () => window.location.reload(),
        openCheatsheet: openShortcuts,
        closeCheatsheet: closeShortcuts,
        isCheatsheetOpen: () => shortcutsDialog.current?.open ?? false,
      });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const dialog = shortcutsDialog.current;
    if (shortcutsOpen && dialog && !dialog.open) dialog.showModal();
  }, [shortcutsOpen]);

  // Navigating closes the menu.
  if (prevPath !== path) {
    setPrevPath(path);
    setOpen(false);
  }

  // Escape closes the menu and returns focus to its button; opening moves focus to the first link.
  useEffect(() => {
    if (!open) return;
    nav.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const summary = headerSummary?.summary;

  return (
    <header className="site-header" data-scrolled={scrolled ? "true" : undefined}>
      <div className="wrap">
        <Link href="/" className="brand">
          <PlimsollMark />
          Plimsoll
        </Link>
        <span className="net-pill">{config.networkName}</span>
        <form
          className="site-search"
          role="search"
          aria-label="Search for an asset"
          onSubmit={searchAsset}
        >
          <label className="sr-only" htmlFor="site-asset-search">
            Asset code and issuer, or contract address
          </label>
          <input
            id="site-asset-search"
            ref={search}
            type="search"
            value={searchValue}
            onChange={(event) => {
              setSearchValue(event.target.value);
              setSearchError("");
            }}
            placeholder="CODE:ISSUER or C…"
            aria-invalid={Boolean(searchError)}
            aria-describedby={searchError ? "site-search-error" : undefined}
          />
          <button type="submit" className="secondary">
            Go
          </button>
          {searchError ? (
            <span id="site-search-error" className="sr-only" role="alert">
              {searchError}
            </span>
          ) : null}
        </form>
        <SearchPalette />
        <div className="header-actions">
          <button
            type="button"
            className="secondary shortcut-trigger"
            aria-haspopup="dialog"
            aria-expanded={shortcutsOpen}
            aria-keyshortcuts="?"
            onClick={openShortcuts}
          >
            Shortcuts <kbd aria-hidden="true">?</kbd>
          </button>
          <ThemeToggle />
          <button
            ref={button}
            type="button"
            className="nav-toggle secondary"
            aria-expanded={open}
            aria-controls="site-nav"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? "Close" : "Menu"}
            <span className="sr-only"> navigation</span>
          </button>
        </div>
        <nav
          id="site-nav"
          ref={nav}
          className="nav"
          data-open={open ? "true" : "false"}
          aria-label="Main"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={
                path === item.href || (item.href !== "/" && path?.startsWith(item.href))
                  ? "page"
                  : undefined
              }
            >
              {item.label}
            </Link>
          ))}
          <a href={DOCS_URL} target="_blank" rel="noreferrer">
            Docs
          </a>
        </nav>
      </div>
      {summary?.active ? (
        <div className="header-asset-summary" data-testid="header-asset-summary">
          <div className="wrap">
            <span className="sr-only">Current asset:</span>
            {summary.content}
          </div>
        </div>
      ) : null}
      {shortcutsOpen ? (
        <ShortcutDialog
          dialogRef={shortcutsDialog}
          onRequestClose={closeShortcuts}
          onClosed={() => setShortcutsOpen(false)}
        />
      ) : null}
    </header>
  );
}

export function IndexerStatusIndicator({
  status: initialStatus,
}: {
  status?: IndexerStatus | null;
}) {
  const [status, setStatus] = useState<IndexerStatus | null | undefined>(initialStatus);
  const [prevInitial, setPrevInitial] = useState(initialStatus);

  if (prevInitial !== initialStatus) {
    setPrevInitial(initialStatus);
    setStatus(initialStatus);
  }

  useEffect(() => {
    if (initialStatus !== undefined) return;
    if (!config.indexerUrl) {
      return;
    }
    let cancelled = false;
    loadIndexerStatus()
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch(() => {
        if (!cancelled) setStatus({ state: "unreachable" });
      });
    return () => {
      cancelled = true;
    };
  }, [initialStatus]);

  if (!status) return null;

  const label =
    status.state === "ok"
      ? "Indexer: healthy"
      : status.state === "lagging"
        ? `Indexer: lagging${
            status.lastEventAgeSeconds !== undefined
              ? ` (last event ${ago(status.lastEventAgeSeconds)})`
              : ""
          }`
        : "Indexer: unreachable";

  return (
    <span
      className={`indexer-status ${status.state}`}
      data-testid="indexer-status"
      data-status={status.state}
      role="status"
    >
      <span className={`status-dot status-dot-${status.state}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

/**
 * Footer indicator for the Stellar RPC endpoint the app reads from. Probes
 * `getHealth` on mount and then every RPC_POLL_MS (skipping hidden tabs), so
 * a dead endpoint shows as unreachable instead of pages failing silently.
 * Passing `status` renders that state without probing (tests, stories).
 */
export function RpcStatusIndicator({ status: initialStatus }: { status?: RpcStatus }) {
  const [status, setStatus] = useState<RpcStatus>(initialStatus ?? { state: "checking" });
  const [prevInitial, setPrevInitial] = useState(initialStatus);

  if (prevInitial !== initialStatus) {
    setPrevInitial(initialStatus);
    if (initialStatus) setStatus(initialStatus);
  }

  useEffect(() => {
    if (initialStatus !== undefined) return;
    let cancelled = false;
    const probe = () => {
      if (document.hidden) return;
      loadRpcStatus().then((s) => {
        if (!cancelled) setStatus(s);
      });
    };
    probe();
    const timer = setInterval(probe, RPC_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [initialStatus]);

  const dot =
    status.state === "connected" ? "ok" : status.state === "checking" ? "lagging" : "unreachable";

  return (
    <span
      className={`rpc-status ${status.state}`}
      data-testid="rpc-status"
      data-status={status.state}
      role="status"
      aria-live="polite"
    >
      <span className={`status-dot status-dot-${dot}`} aria-hidden="true" />
      <span>{rpcStatusLabel(status, config.networkName)}</span>
    </span>
  );
}

export function Footer({
  status,
  rpcStatus,
}: {
  status?: IndexerStatus | null;
  rpcStatus?: RpcStatus;
}) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <span>
          Plimsoll — reserve coverage for Stellar-issued assets. Unaudited software on{" "}
          {config.networkName}.{" "}
          <span
            title={`Deployed contract version v${PROTOCOL_VERSION}`}
            aria-label={`Protocol version ${PROTOCOL_VERSION}`}
            style={{ opacity: 0.6, fontSize: "0.85em" }}
          >
            v{PROTOCOL_VERSION}
          </span>
        </span>
        <RpcStatusIndicator status={rpcStatus} />
        <IndexerStatusIndicator status={status} />
        <span className="row">
          <Link href="/history/">Transaction history</Link>
          <a href={DOCS_URL} target="_blank" rel="noreferrer">
            Docs
          </a>
          <a
            href={explorer.contract(config.network.coverageLedgerId)}
            target="_blank"
            rel="noreferrer"
          >
            Coverage ledger
          </a>
          <a
            href="https://github.com/plimsoll-protocol/plimsoll-contracts"
            target="_blank"
            rel="noreferrer"
          >
            Contracts
          </a>
          <a
            href="https://github.com/plimsoll-protocol/plimsoll-app"
            target="_blank"
            rel="noreferrer"
          >
            App
          </a>
          <a
            href="https://github.com/plimsoll-protocol/plimsoll-indexer"
            target="_blank"
            rel="noreferrer"
          >
            Indexer
          </a>
        </span>
      </div>
    </footer>
  );
}
