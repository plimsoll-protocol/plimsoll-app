import { PlimsollContracts, TESTNET } from "@plimsoll/sdk";

const plimsoll = new PlimsollContracts(TESTNET, {
  retries: 5,
  initialDelayMs: 250,
  maxDelayMs: 8_000,
  backoffFactor: 2,
  jitter: 0.2,
  onRetry: ({ attempt, delayMs, error }) =>
    console.warn(`RPC retry ${attempt} in ${delayMs}ms`, error),
});

// A transaction signed by your wallet.
const signedXdr = "AAAA...";

await plimsoll.submit(signedXdr, { retries: 1, retryDelayMs: 100 });
