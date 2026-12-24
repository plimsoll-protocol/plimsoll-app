import { describe, expect, it, vi } from "vitest";
import {
  ContractCallError,
  DEFAULT_RETRY_POLICY,
  IndexerError,
  computeBackoffDelay,
  isRetryableError,
  normalizeRetryPolicy,
  retry,
  sleep,
} from "../src/index";

const transient = (message = "fetch failed"): TypeError => new TypeError(message);

describe("normalizeRetryPolicy", () => {
  it("fills in the documented defaults", () => {
    expect(normalizeRetryPolicy()).toEqual(DEFAULT_RETRY_POLICY);
  });

  it("clamps settings that would loop forever or wait negatively", () => {
    expect(
      normalizeRetryPolicy({
        retries: -4,
        initialDelayMs: -100,
        maxDelayMs: -1,
        backoffFactor: 0.5,
        jitter: 3,
      }),
    ).toEqual({
      retries: 0,
      initialDelayMs: 0,
      maxDelayMs: 0,
      backoffFactor: 1,
      jitter: 1,
    });
  });

  it("caps an unbounded retry count and keeps an unbounded delay cap", () => {
    expect(
      normalizeRetryPolicy({
        retries: Number.POSITIVE_INFINITY,
        maxDelayMs: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({
      retries: 100,
      initialDelayMs: 500,
      maxDelayMs: Number.POSITIVE_INFINITY,
      backoffFactor: 2,
      jitter: 0,
    });
  });

  it("keeps valid overrides", () => {
    expect(
      normalizeRetryPolicy({
        retries: 5,
        initialDelayMs: 100,
        maxDelayMs: 800,
        backoffFactor: 3,
        jitter: 0.25,
      }),
    ).toEqual({
      retries: 5,
      initialDelayMs: 100,
      maxDelayMs: 800,
      backoffFactor: 3,
      jitter: 0.25,
    });
  });
});

describe("computeBackoffDelay", () => {
  it("doubles the delay and stops at the cap", () => {
    const policy = { initialDelayMs: 100, backoffFactor: 2, maxDelayMs: 500 };
    expect([0, 1, 2, 3, 4].map((attempt) => computeBackoffDelay(attempt, policy))).toEqual([
      100, 200, 400, 500, 500,
    ]);
  });

  it("treats a negative attempt as the first retry", () => {
    expect(computeBackoffDelay(-3, { initialDelayMs: 50 })).toBe(50);
  });

  it("applies jitter between the reduced and full delay", () => {
    const policy = { initialDelayMs: 100, maxDelayMs: 1_000, jitter: 0.5 };
    expect(computeBackoffDelay(0, policy, () => 0)).toBe(50);
    expect(computeBackoffDelay(0, policy, () => 0.5)).toBe(75);
    expect(computeBackoffDelay(0, policy, () => 1)).toBe(100);
  });

  it("returns zero when the initial delay is zero", () => {
    expect(computeBackoffDelay(3, { initialDelayMs: 0, jitter: 0.5 }, () => 0)).toBe(0);
  });
});

describe("isRetryableError", () => {
  it("retries transport, timeout and server-side failures", () => {
    expect(isRetryableError(transient())).toBe(true);
    expect(isRetryableError(new Error("socket hang up"))).toBe(true);
    expect(isRetryableError(new Error("connect ECONNREFUSED 127.0.0.1:8000"))).toBe(true);
    expect(isRetryableError(new DOMException("timed out", "TimeoutError"))).toBe(true);
    expect(isRetryableError(new IndexerError(503, "unavailable"))).toBe(true);
    expect(isRetryableError(new IndexerError(429, "slow down"))).toBe(true);
    expect(isRetryableError({ status: 502, message: "bad gateway" })).toBe(true);
    expect(isRetryableError({ response: { status: 504 } })).toBe(true);
  });

  it("does not retry contract errors, client errors or aborts", () => {
    expect(isRetryableError(new ContractCallError("get_asset", "Error(Contract, #3)"))).toBe(false);
    expect(isRetryableError(new Error("simulation failed: Error(Contract, #5)"))).toBe(false);
    expect(isRetryableError(new IndexerError(404, "missing"))).toBe(false);
    expect(isRetryableError(new IndexerError(400, "bad request"))).toBe(false);
    expect(isRetryableError({ response: { status: 403 } })).toBe(false);
    expect(isRetryableError(new DOMException("aborted", "AbortError"))).toBe(false);
    expect(isRetryableError(new Error("boom"))).toBe(false);
    expect(isRetryableError(null)).toBe(false);
    expect(isRetryableError("fetch failed")).toBe(false);
  });

  it("honours an explicit retryable flag", () => {
    expect(isRetryableError(Object.assign(new Error("boom"), { retryable: true }))).toBe(true);
    expect(isRetryableError(Object.assign(new Error("fetch failed"), { retryable: false }))).toBe(
      false,
    );
  });
});

describe("retry", () => {
  it("returns the first successful result without waiting", async () => {
    const call = vi.fn().mockResolvedValue("ok");
    await expect(retry(call, { retries: 3, initialDelayMs: 0 })).resolves.toBe("ok");
    expect(call).toHaveBeenCalledOnce();
    expect(call).toHaveBeenCalledWith(0);
  });

  it("retries a transient failure and reports each attempt", async () => {
    const call = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(transient())
      .mockRejectedValueOnce(transient())
      .mockResolvedValueOnce("ok");
    const onRetry = vi.fn();

    await expect(retry(() => call(), { retries: 3, initialDelayMs: 1, onRetry })).resolves.toBe(
      "ok",
    );
    expect(call).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry.mock.calls.map(([info]) => info.attempt)).toEqual([1, 2]);
    expect(onRetry.mock.calls.map(([info]) => info.delayMs)).toEqual([1, 2]);
  });

  it("throws the last error once the retries are used up", async () => {
    const call = vi.fn().mockRejectedValue(transient());
    const error = await retry(call, { retries: 2, initialDelayMs: 0 }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TypeError);
    expect(call).toHaveBeenCalledTimes(3);
    expect(call.mock.calls.map(([attempt]) => attempt)).toEqual([0, 1, 2]);
  });

  it("does not retry an error the policy rejects", async () => {
    const call = vi.fn().mockRejectedValue(new ContractCallError("get_asset", "nope"));
    await expect(retry(call, { retries: 5, initialDelayMs: 0 })).rejects.toBeInstanceOf(
      ContractCallError,
    );
    expect(call).toHaveBeenCalledOnce();
  });

  it("accepts a custom shouldRetry", async () => {
    const call = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");
    await expect(
      retry(call, {
        retries: 1,
        initialDelayMs: 0,
        shouldRetry: (error) => error instanceof Error && error.message === "boom",
      }),
    ).resolves.toBe("ok");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("retries a resolved value when shouldRetryResult asks", async () => {
    const call = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("TRY_AGAIN_LATER")
      .mockResolvedValueOnce("PENDING");
    const result = await retry(call, {
      retries: 2,
      initialDelayMs: 0,
      shouldRetryResult: (value) => value === "TRY_AGAIN_LATER",
    });
    expect(result).toBe("PENDING");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("returns the last resolved value when result retries run out", async () => {
    const call = vi.fn().mockResolvedValue("TRY_AGAIN_LATER");
    await expect(
      retry(call, {
        retries: 1,
        initialDelayMs: 0,
        shouldRetryResult: (value) => value === "TRY_AGAIN_LATER",
      }),
    ).resolves.toBe("TRY_AGAIN_LATER");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("makes one call when retries is zero", async () => {
    const call = vi.fn().mockRejectedValue(transient());
    await expect(retry(call, { retries: 0 })).rejects.toBeInstanceOf(TypeError);
    expect(call).toHaveBeenCalledOnce();
  });

  it("does not call the operation when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const call = vi.fn().mockResolvedValue("ok");
    await expect(retry(call, { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(call).not.toHaveBeenCalled();
  });

  it("stops waiting when the signal aborts between attempts", async () => {
    const controller = new AbortController();
    const call = vi.fn().mockRejectedValue(transient());
    const started = Date.now();
    const pending = retry(call, {
      retries: 5,
      initialDelayMs: 5_000,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 5);

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(call).toHaveBeenCalledOnce();
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe("sleep", () => {
  it("resolves immediately for a zero delay", async () => {
    await expect(sleep(0)).resolves.toBeUndefined();
  });

  it("rejects when the signal aborts while waiting", async () => {
    const controller = new AbortController();
    const pending = sleep(10_000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
