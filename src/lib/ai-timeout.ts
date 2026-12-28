export const DEFAULT_AI_TOTAL_TIMEOUT_MS = 45_000;
export const MAX_AI_TOTAL_TIMEOUT_MS = 50_000;
export const DEFAULT_AI_PROVIDER_TIMEOUT_MS = 30_000;
export const MAX_AI_PROVIDER_TIMEOUT_MS = 40_000;

function configuredDuration(name: string, fallback: number, maximum: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}

/** Bounds the provider cascade so it leaves time for extraction and persistence in a 60s route. */
export function createAiDeadline(now = Date.now()): number {
  return now + configuredDuration("AI_TOTAL_TIMEOUT_MS", DEFAULT_AI_TOTAL_TIMEOUT_MS, MAX_AI_TOTAL_TIMEOUT_MS);
}

/** Provider attempts share a single deadline, including retries, fallbacks, and queue wait. */
export function providerAttemptTimeout(deadline: number, now = Date.now()): number {
  const remaining = Math.max(0, deadline - now);
  const configured = configuredDuration(
    "AI_PROVIDER_TIMEOUT_MS",
    DEFAULT_AI_PROVIDER_TIMEOUT_MS,
    MAX_AI_PROVIDER_TIMEOUT_MS,
  );
  return Math.min(remaining, configured);
}

export function isAbortError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current !== "object") return false;
    const candidate = current as { name?: unknown; code?: unknown; cause?: unknown };
    if (
      candidate.name === "AbortError" ||
      candidate.name === "TimeoutError" ||
      candidate.code === "ABORT_ERR" ||
      candidate.code === 20
    ) return true;
    current = candidate.cause;
  }
  return false;
}

export function createProviderTimeoutError(provider: string): Error & {
  status: number;
  code: string;
} {
  const error = new Error(`${provider} provider exceeded its request time budget.`) as Error & {
    status: number;
    code: string;
  };
  error.name = "ProviderTimeoutError";
  error.status = 504;
  error.code = "AI_PROVIDER_TIMEOUT";
  return error;
}

export function isProviderTimeoutError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "AI_PROVIDER_TIMEOUT",
  );
}
