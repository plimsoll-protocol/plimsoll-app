/**
 * Optional in-memory cache for SDK method calls with stale-while-revalidate
 * semantics.
 *
 * Usage:
 *   const cache = new RpcCache({ maxAge: 30_000, staleWhileRevalidate: 60_000 });
 *   const result = await cache.get("key", () => expensiveRpcCall());
 *
 * - `maxAge`: how long a response is considered fresh (ms). Default: 30 000.
 * - `staleWhileRevalidate`: how long a stale entry may be served while a
 *   background refresh runs (ms). Default: 60 000. Set to 0 to disable SWR.
 */

import { RequestDeduplicator } from "./dedupe";

export interface CacheOptions {
  /** Max age before an entry becomes stale (ms). Default: 30 000. */
  maxAge?: number;
  /** Additional window during which stale data may be returned while a
   *  background refresh is in flight (ms). Default: 60 000. */
  staleWhileRevalidate?: number;
}

interface Entry<T> {
  value: T;
  fetchedAt: number;
  revalidating: boolean;
}

export class RpcCache {
  private readonly maxAge: number;
  private readonly staleWhileRevalidate: number;
  private readonly store = new Map<string, Entry<unknown>>();
  private readonly inflight = new RequestDeduplicator();

  constructor(opts: CacheOptions = {}) {
    this.maxAge = opts.maxAge ?? 30_000;
    this.staleWhileRevalidate = opts.staleWhileRevalidate ?? 60_000;
  }

  /** Return a cached value or call `fetch` to populate the cache. */
  async get<T>(key: string, fetch: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const entry = this.store.get(key) as Entry<T> | undefined;

    if (entry) {
      const age = now - entry.fetchedAt;
      if (age < this.maxAge) {
        return entry.value;
      }
      if (age < this.maxAge + this.staleWhileRevalidate) {
        if (!entry.revalidating) {
          entry.revalidating = true;
          fetch()
            .then((value) => {
              this.store.set(key, { value, fetchedAt: Date.now(), revalidating: false });
            })
            .catch(() => {
              entry.revalidating = false;
            });
        }
        return entry.value;
      }
    }

    return this.inflight.run(key, async () => {
      const value = await fetch();
      this.store.set(key, { value, fetchedAt: Date.now(), revalidating: false });
      return value;
    });
  }

  /** Remove all entries. */
  clear(): void {
    this.store.clear();
  }

  /** Remove one entry. */
  delete(key: string): void {
    this.store.delete(key);
  }
}

/** Options for {@link GasEstimateCache}. */
export interface GasCacheOptions {
  /** How long an estimate stays fresh, in milliseconds. Default: 60 000. */
  ttlMs?: number;
  /** Maximum entries kept; least recently used entries are evicted first. Default: 256. */
  maxEntries?: number;
  /** Clock used for expiry, for tests. Default: `Date.now`. */
  now?: () => number;
}

interface GasEntry {
  fee: number;
  expiresAt: number;
}

/**
 * Time-limited cache for resource-fee estimates, keyed by operation and
 * network. Concurrent calls for the same key share one simulation.
 *
 * Failed simulations are represented by `null` from the estimator and are
 * never cached, so a temporary RPC failure does not pin a zero estimate.
 */
export class GasEstimateCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly store = new Map<string, GasEntry>();
  private readonly inflight = new Map<string, Promise<number | null>>();

  constructor(opts: GasCacheOptions = {}) {
    this.ttlMs = opts.ttlMs ?? 60_000;
    this.maxEntries = Math.max(1, opts.maxEntries ?? 256);
    this.now = opts.now ?? Date.now;
  }

  /** Number of fresh or stale entries currently stored. */
  get size(): number {
    return this.store.size;
  }

  /** Return a fresh estimate for `key`, or `undefined` when there is none. */
  get(key: string): number | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency so eviction removes the least recently used entry.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.fee;
  }

  /** Store an estimate for `key`, replacing any existing entry. */
  set(key: string, fee: number): void {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { fee, expiresAt: this.now() + this.ttlMs });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next();
      if (oldest.done) break;
      this.store.delete(oldest.value);
    }
  }

  /**
   * Return a fresh cached estimate, or call `estimate` once even when several
   * callers ask for the same key at the same time. A `null` result (failed
   * simulation) is returned but not cached.
   */
  async getOrSet(key: string, estimate: () => Promise<number | null>): Promise<number | null> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const fee = await estimate();
        if (fee !== null) this.set(key, fee);
        return fee;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, promise);
    return promise;
  }

  /** Remove all entries. */
  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }

  /** Remove one entry. */
  delete(key: string): void {
    this.store.delete(key);
  }
}
