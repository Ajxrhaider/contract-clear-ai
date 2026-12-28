import assert from "node:assert/strict";
import test from "node:test";
import {
  createAiDeadline,
  createProviderTimeoutError,
  isAbortError,
  isProviderTimeoutError,
  providerAttemptTimeout,
} from "./ai-timeout";

const savedTotal = process.env.AI_TOTAL_TIMEOUT_MS;
const savedProvider = process.env.AI_PROVIDER_TIMEOUT_MS;

test("provider attempts share bounded AI and provider deadlines", () => {
  delete process.env.AI_TOTAL_TIMEOUT_MS;
  delete process.env.AI_PROVIDER_TIMEOUT_MS;
  const now = 1_000;
  const deadline = createAiDeadline(now);
  assert.equal(deadline - now, 45_000);
  assert.equal(providerAttemptTimeout(deadline, now), 30_000);
  assert.equal(providerAttemptTimeout(deadline, deadline - 8_000), 8_000);
  assert.equal(providerAttemptTimeout(deadline, deadline), 0);
});

test("timeout configuration is clamped to safe ceilings", () => {
  process.env.AI_TOTAL_TIMEOUT_MS = "90000";
  process.env.AI_PROVIDER_TIMEOUT_MS = "70000";
  assert.equal(createAiDeadline(100) - 100, 50_000);
  assert.equal(providerAttemptTimeout(100_000, 100), 40_000);
});

test("AbortError and timeout errors are safely classified", () => {
  assert.equal(isAbortError(new DOMException("aborted", "AbortError")), true);
  assert.equal(isAbortError({ name: "ProviderError", cause: { code: 20 } }), true);
  assert.equal(isAbortError(new Error("unrelated failure")), false);

  const error = createProviderTimeoutError("gemini");
  assert.equal(error.name, "ProviderTimeoutError");
  assert.equal(error.status, 504);
  assert.equal(error.code, "AI_PROVIDER_TIMEOUT");
  assert.equal(isProviderTimeoutError(error), true);
});

test.after(() => {
  if (savedTotal === undefined) delete process.env.AI_TOTAL_TIMEOUT_MS;
  else process.env.AI_TOTAL_TIMEOUT_MS = savedTotal;
  if (savedProvider === undefined) delete process.env.AI_PROVIDER_TIMEOUT_MS;
  else process.env.AI_PROVIDER_TIMEOUT_MS = savedProvider;
});
