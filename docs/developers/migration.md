# Migrating from direct RPC calls to the SDK

This guide shows how to replace hand-written Soroban RPC and indexer code with
`@plimsoll/sdk`. The SDK wraps the same RPC calls, decodes results into typed
objects, turns contract errors into codes, and prepares unsigned transactions
for writes. It never handles secret keys.

## Why migrate

- **Correct decoding.** Amounts stay `bigint`, hashes are hex strings, and
  optional results are `null`. You no longer map raw XDR field names.
- **Same rules as the contracts.** `coverage`, `isCovered` and the status
  helpers use the network configuration and tier enums from one place.
- **Safer writes.** Prepared XDR transactions are built against the live
  network, and `submit` retries `TRY_AGAIN_LATER` and waits for the result.
- **Errors you can branch on.** A failed simulation throws `ContractCallError`
  with the contract error number in `code`.

## Install and configure

```bash
npm install @plimsoll/sdk
```

```ts
import { PlimsollContracts, TESTNET } from "@plimsoll/sdk";

const plimsoll = new PlimsollContracts(TESTNET);
```

Pass your own `NetworkConfig` in place of `TESTNET` to use a different
deployment. The config has `rpcUrl`, `horizonUrl`, `networkPassphrase`,
`coverageLedgerId` and `reporterRegistryId`.

## Read coverage

### Before: direct RPC simulation

With raw `@stellar/stellar-sdk` you build a throwaway transaction, simulate it,
check for an error, decode the `ScVal`, and map each field yourself:

```ts
import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

const server = new rpc.Server(TESTNET.rpcUrl);
const ledger = new Contract(TESTNET.coverageLedgerId);
const sac = TESTNET.assets.PUSD.sac;

const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), {
  fee: BASE_FEE,
  networkPassphrase: TESTNET.networkPassphrase,
})
  .addOperation(ledger.call("coverage", nativeToScVal(sac, { type: "address" }), nativeToScVal(1, { type: "u32" })))
  .setTimeout(30)
  .build();

const sim = await server.simulateTransaction(tx);
if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);

const raw = scValToNative(sim.result.retval);
const coverage = raw
  ? {
      bps: Number(raw.bps),
      supply: BigInt(raw.supply),
      reserves: BigInt(raw.reserves),
      tier: Number(raw.tier),
      supplyLedger: Number(raw.supply_ledger),
      supplyTimestamp: Number(raw.supply_timestamp),
      reportAsOf: Number(raw.report_as_of),
    }
  : null;
```

### After: `PlimsollContracts.coverage`

```ts
import { PlimsollContracts, TESTNET, Tier, bpsToPercent, formatUnits } from "@plimsoll/sdk";

const plimsoll = new PlimsollContracts(TESTNET);
const sac = TESTNET.assets.PUSD.sac;

const coverage = await plimsoll.coverage(sac, Tier.Transcribed);
if (coverage) {
  console.log(bpsToPercent(coverage.bps)); // "102.00%"; null when supply is zero
  console.log(formatUnits(coverage.reserves)); // "1,020,000"
}
```

`coverage` returns `Coverage | null` with `bps`, `supply`, `reserves`, `tier`,
`supplyLedger`, `supplyTimestamp` and `reportAsOf`.

## Check coverage the way a contract does

### Before

Simulate `is_covered(sac, min_bps, max_age, min_tier)` and read the boolean
from `sim.result.retval`:

```ts
const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), {
  fee: BASE_FEE,
  networkPassphrase: TESTNET.networkPassphrase,
})
  .addOperation(
    ledger.call(
      "is_covered",
      nativeToScVal(sac, { type: "address" }),
      nativeToScVal(10_000, { type: "u32" }),
      nativeToScVal(604_800, { type: "u64" }),
      nativeToScVal(2, { type: "u32" }),
    ),
  )
  .setTimeout(30)
  .build();

const sim = await server.simulateTransaction(tx);
if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
const covered = scValToNative(sim.result.retval) === true;
```

### After

```ts
import { Tier } from "@plimsoll/sdk";

const covered = await plimsoll.isCovered(sac, 10_000, 604_800, Tier.IssuerSigned);
```

Use `Tier.Transcribed`, `Tier.IssuerSigned` or `Tier.AuditorSigned` instead of
the numbers `1`, `2` and `3`.

## Read reports, supply and reporters

Each contract read has a typed method. The old `get_report(sac, tier)` call and
the manual `decodeReport` step become one call:

| Direct contract call | SDK method | Returns |
| --- | --- | --- |
| `get_asset(sac)` | `getAsset(sac)` | `AssetRecord \| null` |
| `get_supply(sac)` | `getSupply(sac)` | `SupplySnapshot \| null` |
| `get_report(sac, tier)` | `getReport(sac, tier)` | `ReserveReport \| null` |
| `get_reports(sac)` | `getReports(sac)` | `ReserveReport[]`, latest per tier |
| `get_reporter(address)` | `getReporter(address)` | `ReporterInfo \| null` |
| `registry.admin()` | `registryAdmin()` | `string` |
| `ledger.admin()` | `ledgerAdmin()` | `string` |
| `asset_metadata(sac)` | `getAssetMetadata(sac)` | `AssetMeta`, with SAC fallback |

```ts
const report = await plimsoll.getReport(sac, Tier.IssuerSigned);
const supply = await plimsoll.getSupply(sac);
const reporter = await plimsoll.getReporter(address);
```

If you only need the SAC's code and issuer, use `getAssetMetadata(sac)`
instead of calling the SAC's `name()` and parsing `"CODE:ISSUER"` yourself.

## Prepare and submit a reserve report

### Before: build and prepare the transaction yourself

```ts
import { Account, BASE_FEE, Contract, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";

const source = await server.getAccount(reporter);
const tx = new TransactionBuilder(source, {
  fee: BASE_FEE,
  networkPassphrase: TESTNET.networkPassphrase,
})
  .addOperation(
    ledger.call(
      "post_reserve",
      nativeToScVal(reporter, { type: "address" }),
      nativeToScVal(sac, { type: "address" }),
      nativeToScVal(amount, { type: "i128" }),
      nativeToScVal(BigInt(asOf), { type: "u64" }),
      xdr.ScVal.scvBytes(Buffer.from(docHash, "hex")),
      nativeToScVal(docUri, { type: "string" }),
    ),
  )
  .setTimeout(300)
  .build();
const prepared = await server.prepareTransaction(tx);
const unsignedXdr = prepared.toXDR();
```

### After: prepare, sign, submit

```ts
import { parseUnits, sha256Hex } from "@plimsoll/sdk";
import { signTransaction } from "@stellar/freighter-api";

const unsignedXdr = await plimsoll.preparePostReserve({
  reporter,
  sac,
  amount: parseUnits("1,020,000"), // bigint, 7 decimals
  asOf: Math.floor(Date.now() / 1000),
  docHash: await sha256Hex(await file.arrayBuffer()),
  docUri: "https://example.com/reserves/2026-10.pdf",
});

const { signedTxXdr } = await signTransaction(unsignedXdr, {
  networkPassphrase: TESTNET.networkPassphrase,
  address: reporter,
});

const hash = await plimsoll.submit(signedTxXdr);
```

The same pattern covers the other writes:

| Contract call | SDK method |
| --- | --- |
| `list_asset(sac)` | `prepareListAsset(source, sac)` |
| `deploy_sac(code, issuer)` | `prepareDeploySac(source, code, issuer)` |
| `post_reserve(...)` | `preparePostReserve(args)` |
| `set_reporter(reporter, role, name)` | `prepareSetReporter(admin, reporter, role, name)` |
| `revoke(reporter)` | `prepareRevoke(admin, reporter)` |

`preparePostReserve` takes `amount` in smallest units as a `bigint`. Use
`parseUnits` for a human string and `formatUnits` only for display. `docHash`
is a 64-character hex sha256; `sha256Hex` hashes a `Uint8Array` or
`ArrayBuffer`.

## Handle contract errors

### Before

You parse the error string from a failed simulation by hand:

```ts
if (rpc.Api.isSimulationError(sim)) {
  const message = sim.error;
  const match = /Error\(Contract, #(\d+)\)/.exec(message);
  const code = match ? Number(match[1]) : undefined;
}
```

### After

```ts
import { ContractCallError, LedgerError } from "@plimsoll/sdk";

try {
  await plimsoll.preparePostReserve(args);
} catch (err) {
  if (err instanceof ContractCallError && err.code === LedgerError.NotReporter) {
    console.error("This address is not a registered reporter.");
  } else {
    throw err;
  }
}
```

`ContractCallError.code` is the contract error number, or `undefined` for a
non-contract failure such as an unreachable RPC. Use `LedgerError`,
`RegistryError` and `VaultError`, or `describeError(code, contract)` for a
default message.

## Replace indexer fetches with `IndexerClient`

### Before

```ts
const response = await fetch(`${indexerUrl}/v1/assets/${sac}?min_tier=2`);
if (!response.ok) throw new Error(`Indexer error ${response.status}`);
const asset = await response.json();
// asset.supply.amount is a string; asset.coverage.bps may be null.
```

### After

```ts
import { IndexerClient } from "@plimsoll/sdk";

const indexer = new IndexerClient(indexerUrl);
const asset = await indexer.getAsset(sac, 2);
const assets = await indexer.listAssets(2);
const reports = await indexer.reportHistory(sac, 50);
```

`IndexerClient` adds timeouts and abort support, throws `IndexerError` with the
HTTP status, and types the response. `IndexerAbortError` distinguishes a
caller abort from a timeout. Keep raw `fetch` only if you need an endpoint the
client does not wrap.

## Verify documents and read Horizon data

- Use `sha256Hex(data)` and `matchesHash(body, expectedHex)` instead of
  `crypto.subtle.digest` and manual hex conversion.
- Use `parseBreakdown(bytes)` to check a supply breakdown payload.
- Use `fetchAssetRecord`, `fetchIssuerAssetCodes`, `fetchHomeDomain` and
  `checkStellarToml` from `@plimsoll/sdk` for Horizon and `stellar.toml`
  reads.
- Use `validateDocUri(uri)` before asking a wallet to sign, instead of
  repeating the ledger's empty/too-long/scheme checks in your own form.

## Migrate in small steps

1. Replace the RPC server and contract setup with one `PlimsollContracts`.
2. Move reads to `coverage`, `isCovered`, `getReport` and `getSupply`.
3. Replace manual transaction building with `prepare*` methods and `submit`.
4. Catch `ContractCallError` and switch on `code`.
5. Swap indexer `fetch` calls for `IndexerClient` methods.
6. Remove the raw `@stellar/stellar-sdk` import where the SDK now covers it.

You can keep both paths during the move: the SDK returns plain values, so a
migrated read can sit beside an unmigrated one in the same module.
