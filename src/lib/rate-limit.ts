interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RateLimitState {
  buckets: Map<string, RateLimitBucket>;
}

declare global {
  var __contractClearAiRateLimitState: RateLimitState | undefined;
}

const state =
  globalThis.__contractClearAiRateLimitState ??
  (globalThis.__contractClearAiRateLimitState = { buckets: new Map<string, RateLimitBucket>() });

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Small process-local burst limiter. It is useful as a first line of defense, but serverless
 * deployments should also configure an edge/WAF or a shared rate-limit store for global limits.
 */
export function checkRateLimit(key: string, limit: number, windowMilliseconds: number): RateLimitResult {
  const now = Date.now();
  let bucket = state.buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMilliseconds };
    state.buckets.set(key, bucket);
  }

  if (state.buckets.size > 5000) {
    for (const [storedKey, storedBucket] of state.buckets) {
      if (storedBucket.resetAt <= now) state.buckets.delete(storedKey);
    }
    while (state.buckets.size > 5000) {
      const oldestKey = state.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      state.buckets.delete(oldestKey);
    }
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

export function getClientAddress(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 100);
  const forwardedFor = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwardedFor || "unknown").slice(0, 100);
}
