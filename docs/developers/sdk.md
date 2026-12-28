# TypeScript SDK

`@plimsoll/sdk` lives in `packages/sdk` of the app repo. It reads the
contracts through RPC simulation, builds prepared transactions for writes, and
wraps the indexer API. It never holds keys.

For React applications, [`@plimsoll/react`](../../packages/react/README.md)
provides `useCoverageStatus`, `useReports`, and `useReporter` hooks over the
SDK's indexer and contract clients.

## Read coverage

```ts
import { PlimsollContracts, TESTNET, Tier, bpsToPercent, formatUnits } from "@plimsoll/sdk";

const plimsoll = new PlimsollContracts(TESTNET);
const sac = TESTNET.assets.PUSD.sac;

const cov = await plimsoll.coverage(sac, Tier.Transcribed);
// { bps: 10200, supply: 10000000000000n, reserves: 10200000000000n,
//   tier: 2, supplyLedger: 5034657, supplyTimestamp: 1791196882, reportAsOf: 1791158400 }

bpsToPercent(cov!.bps);        // "102.00%"
formatUnits(cov!.reserves);    // "1,020,000"
```

## Command line

The package installs a `plimsoll` command. It reads and submits through the
testnet deployment by default and never asks for a secret key.

```bash
npx plimsoll coverage PUSD [--tier transcribed|issuer-signed|auditor-signed] [--json]
npx plimsoll reporter <G...> [--json]
npx plimsoll report --reporter <G...> --asset <sac|code> --amount <units> \
  (--doc <file> | --doc-hash <64-hex>) --doc-uri <uri> [--as-of <time>] [--json]
npx plimsoll submit <xdr | -> [--json]
npx plimsoll submit --file <path> [--json]
```

`report` prints an unsigned `post_reserve` transaction. Sign it with a wallet
or the Stellar CLI, then pass the signed XDR to `submit`. `--amount` is in
whole asset units and is converted to 7 decimals. Exit codes: 0 success, 1
command failed, 2 invalid usage. Network flags (`--rpc-url`, `--passphrase`,
`--coverage-ledger`, `--reporter-registry`) override the `PLIMSOLL_*`
environment variables.

## Reference

### `PlimsollContracts`

| Method | Returns |
| --- | --- |
| `getAsset(sac)` | `AssetRecord \| null` |
| `getSupply(sac)` | `SupplySnapshot \| null` |
| `getAssetMetadata(sac)` | `AssetMeta` (`code`, `issuer`, `displayName`); reads `asset_metadata` and falls back to the SAC's own `name()` on a ledger without it |
| `getReport(sac, tier)` | `ReserveReport \| null` |
| `getReports(sac)` | `ReserveReport[]`, every tier's latest report in one call |
| `coverage(sac, minTier)` | `Coverage \| null` |
| `isCovered(sac, minBps, maxAgeSeconds, minTier)` | `boolean` |
| `getReporter(address)` | `ReporterInfo \| null` |
| `registryAdmin()` | the registry's admin address |
| `ledgerAdmin()` | the coverage ledger's admin address |
| `prepareListAsset(source, sac)` | unsigned XDR |
| `prepareDeploySac(source, code, issuer)` | unsigned XDR |
| `preparePostReserve({ reporter, sac, amount, asOf, docHash, docUri })` | unsigned XDR |
| `prepareSetReporter(admin, reporter, role, name)` | unsigned XDR; `name` must be 1–64 UTF-8 bytes |
| `prepareRevoke(admin, reporter)` | unsigned XDR |
| `estimateFee(operation)` | resource fee in stroops via simulation, or `0` on error; cached per operation, keyed by network |
| `feeCache` | per-client `GasEstimateCache` (`get`, `set`, `delete`, `clear`) for fee estimates |
| `submit(signedXdr)` | transaction hash, after it succeeds |

### Gas estimate cache

Fee estimates are cached for 60 seconds per operation and network passphrase so
repeated calls do not simulate the same operation again. Concurrent calls for
the same key share one in-flight simulation, and failed simulations are not
cached. Use `new GasEstimateCache({ ttlMs, maxEntries })` to tune the cache, pass
`{ cache: false }` as the fourth argument of `estimateFee` to bypass it, or call
`clearFeeEstimateCache()` to clear the shared cache used by the top-level
function. Each `ContractClient` owns its cache as `feeCache`.

A failed simulation throws `ContractCallError`. For contract errors its `code`
is the error number (undefined otherwise); compare it with the `LedgerError`,
`RegistryError` and `VaultError` enums, or call `describeError(code, "ledger" | "registry" | "vault")`
for a default message.

```ts
try {
  await plimsoll.preparePostReserve(args);
} catch (e) {
  if (e instanceof ContractCallError && e.code === LedgerError.NotReporter) { /* ... */ }
}
```

### Retries and backoff

Both clients retry an RPC call that failed for a transient reason: a network
error, a timeout, a 429 rate limit or a 5xx answer. A contract error or another
4xx answer is returned immediately. `submit` also retries `TRY_AGAIN_LATER`
and never retries `ERROR`.

The default is three retries with a 500 ms delay that doubles up to 30 seconds.
Pass a `RetryPolicy` as the second argument to `PlimsollContracts`, or the
third to `CoveredVaultClient`:

```ts
const plimsoll = new PlimsollContracts(TESTNET, {
  retries: 5,
  initialDelayMs: 250,
  maxDelayMs: 8_000,
  jitter: 0.2,
  onRetry: ({ attempt, delayMs }) => console.warn(attempt, delayMs),
});
```

`retry`, `computeBackoffDelay` and `isRetryableError` are exported for your own
calls. `signal` cancels a pending call or the wait between attempts.

### `CoveredVaultClient`

`new CoveredVaultClient(TESTNET, TESTNET.coveredVaultId)`, sharing its RPC plumbing with `PlimsollContracts`.

| Method | Returns |
| --- | --- |
| `config()` | `VaultConfig \| null` (`ledger, asset, minBps, maxAge, minTier`) |
| `balance(address)` | `bigint` |
| `prepareDeposit(from, amount)` | unsigned XDR |
| `prepareWithdraw(to, amount)` | unsigned XDR |

### Posting a report

```ts
import { parseUnits, sha256Hex } from "@plimsoll/sdk";
import { signTransaction } from "@stellar/freighter-api";

const xdr = await plimsoll.preparePostReserve({
  reporter: issuer,
  sac,
  amount: parseUnits("1,020,000"),
  asOf: Date.UTC(2026, 9, 5) / 1000,
  docHash: await sha256Hex(await file.arrayBuffer()),
  docUri: "https://example.com/reserves/2026-10.pdf",
});
const { signedTxXdr } = await signTransaction(xdr, {
  networkPassphrase: TESTNET.networkPassphrase,
  address: issuer,
});
const hash = await plimsoll.submit(signedTxXdr);
```

### Managing reporters

Only the registry admin can set or revoke a reporter. Pass the admin address as
the transaction source and have that account sign the prepared XDR. Names are
checked locally to match the contract: 1 to 64 UTF-8 bytes.

```ts
import { Role } from "@plimsoll/sdk";

const admin = await plimsoll.registryAdmin();
const xdr = await plimsoll.prepareSetReporter(admin, reporter, Role.Auditor, "Acme Audit LLP");
const { signedTxXdr } = await signTransaction(xdr, {
  networkPassphrase: TESTNET.networkPassphrase,
  address: admin,
});
const hash = await plimsoll.submit(signedTxXdr);

const revokeXdr = await plimsoll.prepareRevoke(admin, reporter);
```

### Contract event listener

`subscribeContractEvents(handlers, options?)` polls Soroban RPC `getEvents` for
the coverage ledger and reporter registry and dispatches typed events to the
handler that matches their `type`:

```ts
import { subscribeContractEvents } from "@plimsoll/sdk";

const sub = subscribeContractEvents({
  reserve_posted: (event) => console.log(event.sac, event.tier, event.amount),
  supply_posted: (event) => console.log(event.sac, event.amount),
  reporter_set: (event) => console.log(event.reporter, event.role, event.name),
});

// later:
sub.unsubscribe();
```

Supported event types are `asset_listed`, `supply_posted`, `reserve_posted`,
`admin_transferred`, `reporter_set` and `reporter_revoked`. Each event carries
`id`, `contractId`, `ledger`, `ledgerClosedAt` and `txHash`, plus its decoded
fields. Amounts are `bigint` in smallest units; hashes are lowercase hex.

The listener starts at the latest ledger unless you pass `startLedger` or a
saved `cursor`. Save the cursor with `onCursor` and pass it back to resume
without gaps. Poll errors go to `onError` and polling continues. Pass an
`AbortSignal` as `signal` or call `unsubscribe()` to stop.

`decodeContractEvent(event)` decodes one raw RPC event (returns `null` for
unknown events), and `fetchContractEvents({ cursor?, startLedger?, limit? })`
fetches one page of decoded events.

### `IndexerClient`

| Method | Endpoint |
| --- | --- |
| `listAssets(minTier?)` | `GET /v1/assets` |
| `getAsset(sac, minTier?)` | `GET /v1/assets/{sac}` |
| `supplyHistory(sac, limit?)` | `GET /v1/assets/{sac}/supply` |
| `reportHistory(sac, limit?)` | `GET /v1/assets/{sac}/reports` |
| `reporters()` | `GET /v1/reporters` |
| `reporterReports(address, { limit?, before?, asset? })` | `GET /v1/reporters/{address}/reports`, paged with `nextBefore` |
| `reporterReportsAll(address, query?, { maxPages? })` | every page of reporter history merged, with `complete` and `pages` |
| `network()` | `GET /v1/network` |
| `breakdown(hash)` | `GET /v1/breakdowns/{hash}` (raw bytes) |

### Helpers

| Function | Example |
| --- | --- |
| `formatUnits(10200000000000n)` | `"1,020,000"` |
| `parseUnits("1.5")` | `15000000n` |
| `bpsToPercent(9990)` | `"99.90%"` |
| `computeCoverageBps(1020000n, 1000000n)` | `10200n`; `0n` when supply is 0 |
| `coverageStatus(bps, ages, maxAgeSeconds?, minBps?)` | `"covered" \| "under" \| "stale" \| "unknown"` |
| `DEFAULT_MAX_AGE_SECONDS` | freshness default, 7 days |
| `DEFAULT_MIN_BPS` | ratio default, 10,000 (100%) |
| `sacAddress(code, issuer, passphrase)` | the asset's SAC address |
| `sha256Hex(bytes)` / `matchesHash(bytes, hex)` | document checks |
| `RequestDeduplicator` | merges concurrent identical async queries |
| `collectPages(fetchPage, { maxPages? })` | walks a cursor-paginated query with loop guards |
| `collectReporterReports(fetchPage, { maxPages? })` | walks every page of a reporter's report history |
| `OfflineCoverageCache` | IndexedDB-backed last-known coverage fallback (`IndexedDbStore`, `MemoryStore`) |

`coverageStatus` defaults `maxAgeSeconds` to `DEFAULT_MAX_AGE_SECONDS` and
`minBps` to `DEFAULT_MIN_BPS` (100%), so its default behaviour is unchanged. A
consumer that requires 102% can pass `10_200`; one that accepts 98% can pass
`9_800`. `unknown` means a report or ratio is missing; `stale` means the report
or supply snapshot is older than the window, whatever the ratio.

```ts
coverageStatus(10_100, { report: 60 }, DEFAULT_MAX_AGE_SECONDS, 10_200); // "under"
coverageStatus(9_900, { report: 60 }, DEFAULT_MAX_AGE_SECONDS, 9_800); // "covered"
```

## Tests

```bash
npm test                      # unit tests
PLIMSOLL_LIVE=1 npm test      # plus reads against the live testnet contracts
```
