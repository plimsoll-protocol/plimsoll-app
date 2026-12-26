import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IndexerClient, Role, type IndexerReport, type ReporterInfo } from "@plimsoll/sdk";
import { useCoverageStatus, useReports, useReporter } from "../src";

function makeIndexer(payload: unknown, status = 200): IndexerClient {
  return new IndexerClient(
    "https://indexer.example",
    async () =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
}

describe("useCoverageStatus", () => {
  it("classifies coverage using the configured threshold and freshness", async () => {
    const client = makeIndexer({
      coverage: {
        bps: 10_100,
        report_age_seconds: 30,
        supply_age_seconds: 30,
      },
    });
    const { result } = renderHook(() => useCoverageStatus(client, "C123", { minBps: 10_200 }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBe("under");
    expect(result.current.error).toBeNull();
  });

  it("exposes indexer failures instead of treating them as successful unknown data", async () => {
    const client = makeIndexer({ error: "unavailable" }, 503);
    const { result } = renderHook(() => useCoverageStatus(client, "C123"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBe("unknown");
    expect(result.current.error?.message).toBe("unavailable");
  });
});

describe("useReports", () => {
  it("loads reports and passes the requested page size", async () => {
    const report: IndexerReport = {
      tier: "issuer_signed",
      amount: "1000000",
      as_of: "100",
      posted_at: "101",
      reporter: "GREPORTER",
      doc_hash: "ab".repeat(32),
      doc_uri: "https://example.test/report.pdf",
      tx_hash: "tx",
    };
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ reports: [report] })));
    const client = new IndexerClient("https://indexer.example", fetcher);
    const { result } = renderHook(() => useReports(client, "C123", 25));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual([report]);
    expect(fetcher).toHaveBeenCalledWith(
      "https://indexer.example/v1/assets/C123/reports?limit=25",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });
});

describe("useReporter", () => {
  it("returns the registry entry for the requested address", async () => {
    const reporter: ReporterInfo = { role: Role.Auditor, name: "Auditor", addedAt: 12 };
    const getReporter = vi.fn(async () => reporter);
    const client = { getReporter };
    const { result } = renderHook(() => useReporter(client, "GREPORTER"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(reporter);
    expect(getReporter).toHaveBeenCalledWith("GREPORTER");
  });

  it("does not fetch when the address is absent", async () => {
    const getReporter = vi.fn(async (): Promise<ReporterInfo | null> => null);
    const client = { getReporter };
    const { result } = renderHook(() => useReporter(client, null));

    expect(result.current).toEqual({ data: null, loading: false, error: null });
    expect(getReporter).not.toHaveBeenCalled();
  });
});
