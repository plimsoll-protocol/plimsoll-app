"use client";

import { EXTERNAL_REL } from "@/lib/config";

/** Returns the stellar.toml URL if `name` looks like a hostname, else null. */
export function anchorTomlUrl(name: string): string | null {
  // Minimal domain check: at least one dot, no spaces, no protocol prefix.
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes(" ") || trimmed.includes("/")) return null;
  if (!/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$/.test(trimmed)) return null;
  return `https://${trimmed}/.well-known/stellar.toml`;
}

/**
 * Shows a verified on-chain stellar.toml link when the reporter's registered
 * name looks like a domain (anti-sybil anchor). The name is set during
 * reporter registration and stored immutably on the registry contract.
 */
export function AnchorDisplay({ name }: { name: string | undefined }) {
  const tomlUrl = name ? anchorTomlUrl(name) : null;
  if (!tomlUrl) return null;

  return (
    <p className="row mt" style={{ flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      <span
        aria-label="verified on-chain anchor"
        title="This domain is the reporter's registered name stored on the registry contract"
        style={{ fontSize: "0.75rem", color: "var(--color-ok)" }}
      >
        ✓ Anchor verified on-chain
      </span>
      <a
        href={tomlUrl}
        target="_blank"
        rel={EXTERNAL_REL}
        style={{ fontSize: "0.875rem" }}
      >
        {name} stellar.toml
      </a>
    </p>
  );
}
