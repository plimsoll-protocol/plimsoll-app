import { describe, expect, it, vi } from "vitest";
import { IndexerUnavailableError, withCircuitBreaker } from "../lib/indexer-breaker";

type Fetcher = () => Promise<Response>;
const ok: Fetcher = () => Promise.resolve(new Response("{}", { status: 200 }));
const down: Fetcher = () => Promise.reject(new TypeError("fetch failed"));
const timeout: Fetcher = () => Promise.reject(new DOMException("timed out", "TimeoutError"));

function clock(start = 1_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("withCircuitBreaker", () => {
  it("passes requests through while the indexer answers", async () => {
    const inner = vi.fn(ok);
    const f = withCircuitBreaker(inner, { cooldownMs: 60_000 });
    await f("https://indexer.example.com/v1/assets");
    await f("https://indexer.example.com/v1/assets");
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it("fails fast after a network failure, without calling the indexer again", async () => {
    const c = clock();
    const inner = vi.fn(down);
    const f = withCircuitBreaker(inner, { cooldownMs: 60_000, now: c.now });
    await expect(f("https://indexer.example.com/v1/assets")).rejects.toThrow("fetch failed");
    await expect(f("https://indexer.example.com/v1/assets/X")).rejects.toBeInstanceOf(
      IndexerUnavailableError,
    );
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it("opens on a timeout too", async () => {
    const inner = vi.fn(timeout);
    const f = withCircuitBreaker(inner, { cooldownMs: 60_000 });
    await expect(f("u")).rejects.toThrow("timed out");
    await expect(f("u")).rejects.toBeInstanceOf(IndexerUnavailableError);
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it("tries the indexer again once the cooldown has passed", async () => {
    const c = clock();
    const inner = vi.fn(down).mockImplementationOnce(down).mockImplementation(ok);
    const f = withCircuitBreaker(inner, { cooldownMs: 60_000, now: c.now });
    await expect(f("u")).rejects.toThrow();
    c.advance(59_999);
    await expect(f("u")).rejects.toBeInstanceOf(IndexerUnavailableError);
    c.advance(1);
    const res = await f("u");
    expect(res.status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it("treats an HTTP error status as a live indexer", async () => {
    const inner = vi.fn(() => Promise.resolve(new Response("nope", { status: 503 })));
    const f = withCircuitBreaker(inner, { cooldownMs: 60_000 });
    expect((await f("u")).status).toBe(503);
    expect((await f("u")).status).toBe(503);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it("does not open when the caller cancelled its own request", async () => {
    const inner = vi.fn(() => Promise.reject(new DOMException("aborted", "AbortError")));
    const f = withCircuitBreaker(inner, { cooldownMs: 60_000 });
    const ctl = new AbortController();
    ctl.abort();
    await expect(f("u", { signal: ctl.signal })).rejects.toThrow("aborted");
    await expect(f("u", { signal: ctl.signal })).rejects.toThrow("aborted");
    expect(inner).toHaveBeenCalledTimes(2);
  });
});
