/**
 * Retry policy for RPC calls that fail for a transient reason.
 *
 * A call is retried only when {@link isRetryableError} says the failure may
 * succeed on another attempt: a transport error, a timeout, a rate limit or a
 * 5xx answer. Contract errors, 4xx answers and aborts are returned to the
 * caller immediately, because repeating them cannot change the result.
 */

/** Retry settings shared by every RPC client in the SDK. */
export interface RetryPolicy {
  /** Retries after the first attempt. Default 3. */
  retries?: number;
  /** Delay before the first retry, in milliseconds. Default 500. */
  initialDelayMs?: number;
  /** Upper bound for any single delay, in milliseconds. Default 30 000. */
  maxDelayMs?: number;
  /** Multiplier applied after every failed attempt. Default 2. */
  backoffFactor?: number;
  /**
   * Fraction of each delay to randomise, from 0 to 1. The delay is scaled by a
   * random factor between `1 - jitter` and `1`, which spreads out retries from
   * many clients. Default 0 (no jitter).
   */
  jitter?: number;
  /** Cancels a pending call or the delay between attempts. */
  signal?: AbortSignal;
  /** Called before every retry, for logging or metrics. */
  onRetry?: (info: RetryAttemptInfo) => void;
}

/** Describes one scheduled retry. */
export interface RetryAttemptInfo {
  /** The retry that is about to run, counting from 1. */
  attempt: number;
  /** How long the caller waits before that retry, in milliseconds. */
  delayMs: number;
  /** The error that triggered the retry, when the attempt rejected. */
  error?: unknown;
}

/** Options for {@link retry}. */
export interface RetryOptions<T> extends RetryPolicy {
  /**
   * Decides whether a rejected attempt may be retried. Defaults to
   * {@link isRetryableError}.
   */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  /**
   * Decides whether a resolved value should be treated as a retryable
   * failure. Defaults to never retrying a resolved call.
   */
  shouldRetryResult?: (result: T, attempt: number) => boolean;
  /** Source of randomness for jitter. Defaults to `Math.random`. */
  random?: () => number;
}

/** A retry policy with every numeric setting resolved. */
export interface ResolvedRetryPolicy {
  retries: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffFactor: number;
  jitter: number;
}

/** The defaults used when a caller does not configure a policy. */
export const DEFAULT_RETRY_POLICY: Readonly<ResolvedRetryPolicy> = Object.freeze({
  retries: 3,
  initialDelayMs: 500,
  maxDelayMs: 30_000,
  backoffFactor: 2,
  jitter: 0,
});

/** The most retries any policy may request, so a bad value cannot loop forever. */
export const MAX_RETRIES = 100;

const clamp = (value: number, min: number, max = Number.POSITIVE_INFINITY): number => {
  if (Number.isNaN(value)) return min;
  return Math.min(Math.max(value, min), max);
};

/**
 * Fills in defaults and clamps out-of-range settings, so a bad configuration
 * degrades to a safe one instead of producing negative delays or a loop that
 * never ends. `retries` is capped at {@link MAX_RETRIES}.
 */
export function normalizeRetryPolicy(policy: RetryPolicy = {}): ResolvedRetryPolicy {
  return {
    retries: Math.floor(clamp(policy.retries ?? DEFAULT_RETRY_POLICY.retries, 0, MAX_RETRIES)),
    initialDelayMs: clamp(policy.initialDelayMs ?? DEFAULT_RETRY_POLICY.initialDelayMs, 0),
    maxDelayMs: clamp(policy.maxDelayMs ?? DEFAULT_RETRY_POLICY.maxDelayMs, 0),
    backoffFactor: clamp(policy.backoffFactor ?? DEFAULT_RETRY_POLICY.backoffFactor, 1),
    jitter: clamp(policy.jitter ?? DEFAULT_RETRY_POLICY.jitter, 0, 1),
  };
}

/**
 * Delay before retry number `attempt`, counting from 0.
 *
 * The delay grows as `initialDelayMs * backoffFactor ** attempt`, capped at
 * `maxDelayMs`, then optionally reduced by a random amount no larger than
 * `jitter` times the delay.
 */
export function computeBackoffDelay(
  attempt: number,
  policy: RetryPolicy = {},
  random: () => number = Math.random,
): number {
  const resolved = normalizeRetryPolicy(policy);
  const step = Math.max(0, Math.floor(attempt));
  const grown = resolved.initialDelayMs * resolved.backoffFactor ** step;
  const capped = Math.min(grown, resolved.maxDelayMs);
  if (resolved.jitter <= 0 || capped <= 0) return Math.round(capped);
  const factor = 1 - resolved.jitter + random() * resolved.jitter;
  return Math.round(Math.min(capped * factor, resolved.maxDelayMs));
}

interface ErrorShape {
  name?: unknown;
  message?: unknown;
  status?: unknown;
  retryable?: unknown;
  response?: { status?: unknown };
}

function httpStatusOf(error: ErrorShape): number | undefined {
  if (typeof error.status === "number") return error.status;
  const nested = error.response;
  if (nested && typeof nested.status === "number") return nested.status;
  return undefined;
}

/**
 * True when a failure is worth another attempt.
 *
 * Retryable: transport failures, timeouts, HTTP 408/425/429 and 5xx answers,
 * and errors that explicitly set `retryable: true`.
 *
 * Not retryable: contract errors (a simulation that ran and rejected the
 * call), other HTTP 4xx answers, aborts, and errors that explicitly set
 * `retryable: false`.
 */
export function isRetryableError(error: unknown): boolean {
  if (error == null) return false;
  if (typeof error !== "object") return false;

  const shape = error as ErrorShape;
  const name = typeof shape.name === "string" ? shape.name : "";
  const message = typeof shape.message === "string" ? shape.message : "";

  // A contract rejected the call; the same transaction fails the same way.
  if (name === "ContractCallError" || /Error\(Contract, #\d+\)/.test(message)) return false;
  if (name === "AbortError" || name === "IndexerAbortError") return false;
  if (name === "NotFoundError") return false;
  if (shape.retryable === true) return true;
  if (shape.retryable === false) return false;

  const status = httpStatusOf(shape);
  if (status !== undefined) {
    return status === 408 || status === 425 || status === 429 || status >= 500;
  }

  if (name === "TimeoutError" || name === "NetworkError") return true;

  return /fetch failed|network|timed out|timeout|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|rate limit|too many requests|try again later/i.test(
    message,
  );
}

/** Rejects with the signal's reason (or a DOMException) once it aborts. */
function abortError(signal: AbortSignal): unknown {
  const reason: unknown = signal.reason;
  return reason instanceof Error
    ? reason
    : new DOMException("The operation was aborted.", "AbortError");
}

/** Resolves after `ms`, or rejects as soon as `signal` aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  if (ms <= 0) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError(signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Runs `fn` until it succeeds, is aborted, or the retries are used up.
 *
 * `fn` receives the attempt number, counting from 0, so a caller can log or
 * alter its request. A rejected attempt is retried when `shouldRetry` returns
 * true; a resolved one is returned unless `shouldRetryResult` asks for another
 * attempt. When the retries are exhausted the last error is thrown, or the
 * last value is returned.
 *
 * @example
 * ```ts
 * const health = await retry(
 *   () => server.getHealth(),
 *   { retries: 2, initialDelayMs: 250, maxDelayMs: 1_000 },
 * );
 * ```
 */
export async function retry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions<T> = {},
): Promise<T> {
  const policy = normalizeRetryPolicy(options);
  const shouldRetry = options.shouldRetry ?? isRetryableError;
  const shouldRetryResult = options.shouldRetryResult;
  const random = options.random ?? Math.random;
  const signal = options.signal;

  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw abortError(signal);

    try {
      const result = await fn(attempt);
      if (attempt >= policy.retries || !shouldRetryResult?.(result, attempt)) return result;
      const delayMs = computeBackoffDelay(attempt, policy, random);
      options.onRetry?.({ attempt: attempt + 1, delayMs });
      await sleep(delayMs, signal);
    } catch (error) {
      if (attempt >= policy.retries || !shouldRetry(error, attempt)) throw error;
      const delayMs = computeBackoffDelay(attempt, policy, random);
      options.onRetry?.({ attempt: attempt + 1, delayMs, error });
      await sleep(delayMs, signal);
    }
  }
}
