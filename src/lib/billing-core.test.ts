import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { Types } from "mongoose";
import { Environment, Paddle } from "@paddle/paddle-node-sdk";
import paddleCountrySnapshot from "../../data/paddle-countries-2026-10-19.json";
import worldBankIncome from "../../data/world-bank-fy2027-income-groups.json";
import worldBankRates from "../../data/world-bank-2025-usd-exchange-rates.json";
import {
  BILLING_PRODUCTS,
  BILLING_PRODUCT_KEYS,
  PLAN_ENTITLEMENTS,
  addCalendarMonths,
  addCalendarYears,
  getCreditExpiry,
  getQuotaPeriodEnd,
  getSubscriptionPeriodEnd,
  planHasFeature,
} from "@/lib/billing-catalog";
import {
  buildPaddleUnitPriceOverrides,
  calculatePaddleCountryPrice,
  calculatePaddlePriceForMarket,
  type PaddleExchangeRates,
  type PaddleIncomeGroups,
  type PaddlePricingCountry,
} from "@/lib/paddle-local-pricing";
import { isInitialPaddleTransactionMatch, isProviderTransactionAlreadyProcessed } from "@/lib/billing-event-guards";
import { paystackSignatureIsValid } from "@/lib/paystack";
import { buildQuotaRollbackFilter } from "@/lib/plan-access";
import { resolveVerifiedGoogleIdentity } from "@/lib/google-identity";

const income = worldBankIncome as PaddleIncomeGroups;
const rates = worldBankRates as PaddleExchangeRates;
const allowedCountries: PaddlePricingCountry[] = paddleCountrySnapshot.countries.map((country) => ({
  iso: country.iso,
  transaction_currency: country.transactionCurrency,
  allow_sales: country.allowSales,
}));

const ANNUAL_PAIRS = [
  ["basic_monthly", "basic_annual"],
  ["standard_monthly", "standard_annual"],
  ["plus_monthly", "plus_annual"],
  ["pro_monthly", "pro_annual"],
  ["team_5_monthly", "team_5_annual"],
  ["team_10_monthly", "team_10_annual"],
  ["team_25_monthly", "team_25_annual"],
] as const;

test("approved catalog annual prices are exactly ten times monthly", () => {
  for (const [monthly, annual] of ANNUAL_PAIRS) {
    assert.equal(BILLING_PRODUCTS[annual].usdCents, BILLING_PRODUCTS[monthly].usdCents * 10, `${annual} USD`);
    assert.equal(BILLING_PRODUCTS[annual].ngnKobo, BILLING_PRODUCTS[monthly].ngnKobo * 10, `${annual} NGN`);
  }
});

test("team seat tiers carry approved discounts and pooled scan limits", () => {
  assert.deepEqual(
    [BILLING_PRODUCTS.team_5_monthly.teamDiscountPercent, BILLING_PRODUCTS.team_10_monthly.teamDiscountPercent, BILLING_PRODUCTS.team_25_monthly.teamDiscountPercent],
    [10, 15, 20],
  );
  assert.deepEqual(
    [BILLING_PRODUCTS.team_5_monthly.seats, BILLING_PRODUCTS.team_10_monthly.seats, BILLING_PRODUCTS.team_25_monthly.seats].map((seats) => (seats ?? 0) * 50),
    [250, 500, 1_250],
  );
});

test("plan feature gates match the paid catalog", () => {
  assert.equal(PLAN_ENTITLEMENTS.basic.scanQuota, 5);
  assert.equal(PLAN_ENTITLEMENTS.standard.scanQuota, 12);
  assert.equal(PLAN_ENTITLEMENTS.plus.scanQuota, 30);
  assert.equal(PLAN_ENTITLEMENTS.pro.scanQuota, 50);
  assert.equal(PLAN_ENTITLEMENTS.lifetime.scanQuota, 10);
  assert.equal(planHasFeature("plus", "comparison"), true);
  assert.equal(planHasFeature("plus", "groundedQna"), false);
  assert.equal(planHasFeature("pro", "groundedQna"), true);
  assert.equal(planHasFeature("free", "vault"), false);
});

test("billing periods clamp month ends and scan packs expire one calendar year later", () => {
  assert.equal(addCalendarMonths(new Date("2026-01-31T00:00:00.000Z"), 1).toISOString(), "2026-02-28T00:00:00.000Z");
  assert.equal(addCalendarYears(new Date("2024-02-29T00:00:00.000Z"), 1).toISOString(), "2025-02-28T00:00:00.000Z");
  assert.equal(getSubscriptionPeriodEnd("annual", new Date("2026-10-19T00:00:00.000Z")).toISOString(), "2027-10-19T00:00:00.000Z");
  assert.equal(getQuotaPeriodEnd("lifetime", new Date("2026-10-19T00:00:00.000Z")).toISOString(), "2026-11-18T00:00:00.000Z");
  assert.equal(getCreditExpiry(new Date("2026-10-19T00:00:00.000Z")).toISOString(), "2027-10-19T00:00:00.000Z");
});

test("Google sign-in requires a matching email verified by Google", () => {
  const verifiedAt = new Date("2026-10-19T12:00:00.000Z");
  assert.deepEqual(
    resolveVerifiedGoogleIdentity({
      userEmail: " Person@Example.com ",
      profile: { email: "person@example.com", email_verified: true },
      verifiedAt,
    }),
    { email: "person@example.com", emailVerified: verifiedAt },
  );
  assert.equal(resolveVerifiedGoogleIdentity({
    userEmail: "person@example.com",
    profile: { email: "person@example.com", email_verified: false },
  }), null);
  assert.equal(resolveVerifiedGoogleIdentity({
    userEmail: "person@example.com",
    profile: { email: "another@example.com", email_verified: true },
  }), null);
});

test("scan rollback filters remain bound to the original quota period after a reset", () => {
  const documentId = new Types.ObjectId();
  const originalQuotaResetAt = new Date("2026-10-19T00:00:00.000Z");
  const nextQuotaResetAt = new Date("2026-11-19T00:00:00.000Z");
  const filter = buildQuotaRollbackFilter({ documentId, originalQuotaResetAt });
  assert.equal(filter._id, documentId);
  assert.deepEqual(filter.scansUsed, { $gt: 0 });
  assert.equal(filter.quotaResetsAt, originalQuotaResetAt);
  assert.notEqual(filter.quotaResetsAt, nextQuotaResetAt);
});

test("fixed Paddle pricing preview covers all captured Paddle-enabled countries", () => {
  const allowedCount = allowedCountries.filter((country) => country.allow_sales).length;
  assert.equal(allowedCount, 229);
  let maximumOverrideGroups = 0;

  for (const key of BILLING_PRODUCT_KEYS) {
    const result = buildPaddleUnitPriceOverrides(key, allowedCountries, income, rates);
    const assigned = result.overrides.flatMap((override) => override.country_codes);
    assert.equal(assigned.length, allowedCount, `${key} assigned country count`);
    assert.equal(new Set(assigned).size, allowedCount, `${key} duplicate country assignment`);
    assert.ok(result.overrides.length <= 250, `${key} Paddle override API limit`);
    maximumOverrideGroups = Math.max(maximumOverrideGroups, result.overrides.length);
  }
  assert.ok(maximumOverrideGroups <= 250);
});

test("every fixed Paddle country annual price remains exactly ten times monthly after rounding", () => {
  for (const [monthlyKey, annualKey] of ANNUAL_PAIRS) {
    for (const country of allowedCountries.filter((item) => item.allow_sales)) {
      const monthly = calculatePaddleCountryPrice(monthlyKey, country, income.groups, rates.rates);
      const annual = calculatePaddleCountryPrice(annualKey, country, income.groups, rates.rates);
      assert.equal(annual.currency, monthly.currency, `${country.iso} ${annualKey} currency`);
      assert.equal(Number(annual.amount), Number(monthly.amount) * 10, `${country.iso} ${annualKey} amount`);
    }
  }
});

test("unsupported Paddle currencies use a fixed income-band USD fallback, not live FX", () => {
  const price = calculatePaddlePriceForMarket("pro_monthly", {
    iso: "XZ",
    transactionCurrency: "ZZZ",
    incomeGroup: "lower-middle-income",
    exchangeRateLcuPerUsd: 987_654,
  });
  assert.equal(price.currency, "USD");
  assert.equal(price.amount, "500");
  assert.equal(price.usedUsdFallback, true);
  assert.equal(price.usedLocalCurrency, false);
});

test("early Paddle webhooks match the stored transaction or a pending init placeholder only", () => {
  assert.equal(isInitialPaddleTransactionMatch({ status: "pending", savedReference: "init_abc123", transactionId: "txn_123" }), true);
  assert.equal(isInitialPaddleTransactionMatch({ status: "pending", savedReference: "txn_123", transactionId: "txn_123" }), true);
  assert.equal(isInitialPaddleTransactionMatch({ status: "pending", savedReference: "init_other", transactionId: "txn_123" }), true);
  assert.equal(isInitialPaddleTransactionMatch({ status: "paid", savedReference: "init_abc123", transactionId: "txn_123" }), false);
  assert.equal(isInitialPaddleTransactionMatch({ status: "pending", savedReference: "txn_other", transactionId: "txn_123" }), false);
});

test("provider transaction idempotency rejects repeats independently of webhook event IDs", () => {
  assert.equal(isProviderTransactionAlreadyProcessed("txn_same", "txn_same"), true);
  assert.equal(isProviderTransactionAlreadyProcessed("txn_previous", "txn_next"), false);
  assert.equal(isProviderTransactionAlreadyProcessed(null, "txn_first"), false);
});

test("Paystack verifies only the matching raw-body HMAC-SHA512 signature", () => {
  const priorSecret = process.env.PAYSTACK_SECRET_KEY;
  const secret = "local-test-secret-never-used-in-production";
  const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "ccai-test-reference" } });
  const signature = createHmac("sha512", secret).update(rawBody, "utf8").digest("hex");
  process.env.PAYSTACK_SECRET_KEY = secret;
  try {
    assert.equal(paystackSignatureIsValid(rawBody, signature), true);
    assert.equal(paystackSignatureIsValid(`${rawBody} `, signature), false);
    assert.equal(paystackSignatureIsValid(rawBody, "invalid"), false);
    assert.equal(paystackSignatureIsValid(rawBody, null), false);
  } finally {
    if (priorSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = priorSecret;
  }
});

test("Paddle verifies timestamped body signatures and rejects altered or stale payloads", async () => {
  const paddle = new Paddle("test-api-key-not-used", { environment: Environment.sandbox });
  const secret = "local-test-notification-secret";
  const rawBody = JSON.stringify({ event_id: "evt_test", event_type: "subscription.updated", data: {} });
  const timestamp = Math.floor(Date.now() / 1000);
  const signatureFor = (ts: number, body: string) => {
    const digest = createHmac("sha256", secret).update(`${ts}:${body}`, "utf8").digest("hex");
    return `ts=${ts};h1=${digest}`;
  };

  assert.equal(await paddle.webhooks.isSignatureValid(rawBody, secret, signatureFor(timestamp, rawBody)), true);
  assert.equal(await paddle.webhooks.isSignatureValid(`${rawBody} `, secret, signatureFor(timestamp, rawBody)), false);
  const staleTimestamp = timestamp - 10;
  assert.equal(await paddle.webhooks.isSignatureValid(rawBody, secret, signatureFor(staleTimestamp, rawBody)), false);
});
