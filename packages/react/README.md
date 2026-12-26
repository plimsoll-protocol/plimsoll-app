# @plimsoll/react

React hooks for the [Plimsoll TypeScript SDK](https://github.com/plimsoll-protocol/plimsoll-app/tree/main/packages/sdk).
The hooks read public coverage, reserve-report, and reporter data; they do not
connect wallets or handle keys.

## Install

```bash
npm install @plimsoll/react @plimsoll/sdk react
```

React 18 or later and `@plimsoll/sdk` are peer dependencies.

## Usage

```tsx
"use client";

import { useCoverageStatus, useReports, useReporter } from "@plimsoll/react";
import { IndexerClient, PlimsollContracts, TESTNET } from "@plimsoll/sdk";

const indexer = new IndexerClient("https://plimsoll-indexer.onrender.com");
const contracts = new PlimsollContracts(TESTNET);

export function AssetPanel({ sac, reporterAddress }: {
  sac: string;
  reporterAddress: string;
}) {
  const coverage = useCoverageStatus(indexer, sac);
  const reports = useReports(indexer, sac);
  const reporter = useReporter(contracts, reporterAddress);

  if (coverage.loading || reports.loading || reporter.loading) return <p>Loading…</p>;
  if (coverage.error || reports.error || reporter.error) return <p>Unable to load Plimsoll data.</p>;

  return (
    <section>
      <p>Coverage: {coverage.data}</p>
      <p>{reports.data.length} reserve reports</p>
      <p>Reporter: {reporter.data?.name ?? "Not registered"}</p>
    </section>
  );
}
```

## Hooks

- `useCoverageStatus(indexer, sac, options?)` returns
  `{ data: "covered" | "under" | "stale" | "unknown", loading, error }`.
  It evaluates both reserve-report and supply freshness. Options accept
  `maxAgeSeconds` and `minBps`; the defaults are seven days and 10,000 bps.
- `useReports(indexer, sac, limit?)` returns the latest indexer
  `IndexerReport[]` (default limit 100), with `loading` and `error`.
- `useReporter(contracts, address)` returns the on-chain `ReporterInfo` or
  `null` when the address is not registered, with `loading` and `error`.

Pass `null` or `undefined` for the SAC/address to disable a hook. Disabled hooks
return their empty value without making a request. Failed reads set `error`;
they are not silently converted into successful results.
