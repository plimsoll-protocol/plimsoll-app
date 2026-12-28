import { PlimsollContracts, TESTNET } from "@plimsoll/sdk";

const plimsoll = new PlimsollContracts(TESTNET);
const sac = TESTNET.assets.PUSD!.sac;

/** A wallet that signs prepared transaction XDR, e.g. Freighter in a browser. */
export interface Wallet {
  sign(xdr: string): Promise<string>;
}

/**
 * Lists an asset and posts its first reserve report as one composed chain.
 * Soroban allows one contract operation per transaction, so the chain
 * prepares one XDR per operation; they are signed and submitted in order.
 */
export async function listAndReport(
  wallet: Wallet,
  reporter: string,
  amount: bigint,
  docHash: string,
  docUri: string,
): Promise<string[]> {
  const xdrs = await plimsoll
    .transaction(reporter)
    .listAsset(sac)
    .postReserve({
      reporter,
      sac,
      amount,
      asOf: Math.floor(Date.now() / 1000),
      docHash,
      docUri,
    })
    .build();
  const hashes: string[] = [];
  for (const xdr of xdrs) hashes.push(await plimsoll.submit(await wallet.sign(xdr)));
  return hashes;
}
