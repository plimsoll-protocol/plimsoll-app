"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_MAX_AGE_SECONDS,
  DEFAULT_MIN_BPS,
  coverageStatus,
  type CoverageStatus,
} from "@plimsoll/sdk";
import type {
  IndexerAsset,
  IndexerClient,
  IndexerReport,
  PlimsollContracts,
  ReporterInfo,
} from "@plimsoll/sdk";

export interface AsyncHookResult<T> {
  data: T;
  loading: boolean;
  error: Error | null;
}

export interface CoverageStatusOptions {
  /** Maximum permitted age of both the reserve report and supply snapshot. */
  maxAgeSeconds?: number;
  /** Minimum coverage, in basis points. Defaults to 10,000 (100%). */
  minBps?: number;
}

type AssetReader = Pick<IndexerClient, "getAsset">;
type ReportReader = Pick<IndexerClient, "reportHistory">;
type ReporterReader = Pick<PlimsollContracts, "getReporter">;

const emptyCoverageStatus = (): CoverageStatus => "unknown";
const emptyReports = (): IndexerReport[] => [];
const emptyReporter = (): null => null;

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function useAsyncValue<T>(
  load: () => Promise<T>,
  enabled: boolean,
  createEmptyValue: () => T,
): AsyncHookResult<T> {
  const [state, setState] = useState<AsyncHookResult<T>>(() => ({
    data: createEmptyValue(),
    loading: enabled,
    error: null,
  }));

  useEffect(() => {
    if (!enabled) {
      setState({ data: createEmptyValue(), loading: false, error: null });
      return;
    }

    let active = true;
    setState((current) => ({ ...current, loading: true, error: null }));

    void load().then(
      (data) => {
        if (active) setState({ data, loading: false, error: null });
      },
      (error: unknown) => {
        if (active) setState({ data: createEmptyValue(), loading: false, error: toError(error) });
      },
    );

    return () => {
      active = false;
    };
  }, [createEmptyValue, enabled, load]);

  return state;
}

/**
 * Read the indexer's latest coverage and classify it using both report and
 * supply freshness. Pass a null SAC to disable the read.
 */
export function useCoverageStatus(
  client: AssetReader,
  sac: string | null | undefined,
  options: CoverageStatusOptions = {},
): AsyncHookResult<CoverageStatus> {
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  const minBps = options.minBps ?? DEFAULT_MIN_BPS;
  const load = useCallback(async (): Promise<CoverageStatus> => {
    if (!sac) return "unknown";
    const asset: IndexerAsset = await client.getAsset(sac);
    const coverage = asset.coverage;
    return coverageStatus(
      coverage?.bps,
      {
        report: coverage?.report_age_seconds ?? null,
        supply: coverage?.supply_age_seconds ?? null,
      },
      maxAgeSeconds,
      minBps,
    );
  }, [client, maxAgeSeconds, minBps, sac]);

  return useAsyncValue(load, Boolean(sac), emptyCoverageStatus);
}

/** Read the latest reserve-report history for one SAC from the indexer. */
export function useReports(
  client: ReportReader,
  sac: string | null | undefined,
  limit = 100,
): AsyncHookResult<IndexerReport[]> {
  const load = useCallback(
    () => (sac ? client.reportHistory(sac, limit) : Promise.resolve([])),
    [client, limit, sac],
  );
  return useAsyncValue(load, Boolean(sac), emptyReports);
}

/** Read a reporter's on-chain registry entry. */
export function useReporter(
  client: ReporterReader,
  address: string | null | undefined,
): AsyncHookResult<ReporterInfo | null> {
  const load = useCallback(
    () => (address ? client.getReporter(address) : Promise.resolve(null)),
    [address, client],
  );
  return useAsyncValue(load, Boolean(address), emptyReporter);
}
