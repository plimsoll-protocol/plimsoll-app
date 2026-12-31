import { sha256Hex } from "@plimsoll/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { archiveUrl, loadBreakdown } from "../lib/breakdown";
import { NAV_ITEMS, visibleNavItems } from "../lib/nav";

const BODY = JSON.stringify({
  asset: "PUSD:G",
  ledger: 1,
  authorized: "10",
  authorized_to_maintain_liabilities: "0",
  unauthorized: "0",
  claimable_balances: "0",
  liquidity_pools: "0",
  contracts: "0",
  total: "10",
});
const hashOf = (text: string) => sha256Hex(new TextEncoder().encode(text));

/** Answers archive requests with `body`; the indexer does not have the breakdown. */
const archiveOnly = (body: string) =>
  vi.fn(async (input: string) =>
    input.includes("/v1/") ? new Response("", { status: 404 }) : new Response(body),
  );

afterEach(() => vi.unstubAllGlobals());

describe("loadBreakdown", () => {
  it("falls back to the archive and verifies the bytes against the on-chain hash", async () => {
    const hash = await hashOf(BODY);
    const fetchMock = archiveOnly(BODY);
    vi.stubGlobal("fetch", fetchMock);
    const loaded = await loadBreakdown(hash);
    expect(loaded).toMatchObject({ verified: true, source: "archive" });
    expect(loaded?.breakdown.total).toBe("10");
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(archiveUrl(hash));
  });

  it("prefers the indexer when it has the breakdown", async () => {
    vi.stubGlobal("fetch", async () => new Response(BODY));
    expect(await loadBreakdown(await hashOf(BODY))).toMatchObject({
      verified: true,
      source: "indexer",
    });
  });

  it("reports bytes that do not match the hash instead of hiding them", async () => {
    vi.stubGlobal("fetch", archiveOnly(BODY.replace('"10"', '"11"')));
    expect(await loadBreakdown(await hashOf(BODY))).toMatchObject({ verified: false });
  });

  it("returns null when no source has the breakdown", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    expect(await loadBreakdown("a".repeat(64))).toBeNull();
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    expect(await loadBreakdown("a".repeat(64))).toBeNull();
  });

  it("never builds an archive URL from something that is not a hash", () => {
    expect(archiveUrl("../secrets")).toBeNull();
    expect(archiveUrl("a".repeat(64), "https://x.example/b/")).toBe(
      `https://x.example/b/${"a".repeat(64)}.json`,
    );
  });
});

describe("visibleNavItems", () => {
  it("leaves out pages that only an indexer can fill when there is none", () => {
    const hrefs = visibleNavItems(false).map((i) => i.href);
    expect(hrefs).not.toContain("/analytics/");
    expect(hrefs).not.toContain("/reporters/");
    expect(hrefs).toContain("/mainnet/");
    expect(hrefs).toContain("/report/");
  });

  it("shows every page when an indexer is configured", () => {
    expect(visibleNavItems(true)).toEqual(NAV_ITEMS);
  });
});
