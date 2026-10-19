import { BILLING_PRODUCTS, type BillingProductKey } from "@/lib/billing-catalog";

const CURRENCY_MINOR_UNITS: Record<string, number> = {
  JPY: 0,
  KRW: 0,
  CLP: 0,
  VND: 0,
};

export const PADDLE_OVERRIDE_CURRENCIES = new Set([
  "USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "HKD", "SGD", "SEK", "ARS", "BRL", "CLP", "CNY", "COP", "CZK", "DKK", "HUF", "ILS", "INR", "KRW", "MXN", "NOK", "NZD", "PEN", "PLN", "THB", "TRY", "TWD", "UAH", "VND", "ZAR",
]);

const INCOME_MULTIPLIER: Record<string, number> = {
  "high-income": 1,
  "upper-middle-income": 0.8,
  "lower-middle-income": 0.5,
  "low-income": 0.35,
};

export interface PaddlePricingCountry {
  iso: string;
  transaction_currency?: string;
  allow_sales: boolean;
}

export interface PaddleIncomeGroups {
  classification: string;
  effectiveFrom: string;
  effectiveTo: string;
  groups: Record<string, string>;
}

export interface PaddleExchangeRates {
  year: number;
  lastUpdated: string;
  retrievedOn: string;
  source: string;
  rates: Record<string, number>;
}

export interface PaddleUnitPriceOverride {
  country_codes: string[];
  unit_price: { amount: string; currency_code: string };
}

export interface PaddleCountryPrice {
  amount: string;
  currency: string;
  minorUnits: number;
  incomeGroup: string;
  incomeMultiplier: number;
  usedLocalCurrency: boolean;
  usedUsdFallback: boolean;
}

export interface PaddlePriceMarket {
  iso: string;
  transactionCurrency: string;
  incomeGroup: string;
  exchangeRateLcuPerUsd: number | null;
}

export interface PaddleOverrideBuildResult {
  overrides: PaddleUnitPriceOverride[];
  counts: { localCurrency: number; usdFallback: number; excluded: number };
}

function usdToMinorAmount(usdCents: number, rate: number, multiplier: number, currency: string): string {
  const exponent = CURRENCY_MINOR_UNITS[currency] ?? 2;
  const major = (usdCents / 100) * rate * multiplier;
  const minor = Math.max(1, Math.round(major * (10 ** exponent)));
  if (!Number.isSafeInteger(minor)) throw new Error(`Calculated price overflowed for ${currency}.`);
  return String(minor);
}

/** Calculate a fixed localized price from the approved income band and exchange-rate snapshot. */
export function calculatePaddlePriceForMarket(key: BillingProductKey, market: PaddlePriceMarket): PaddleCountryPrice {
  const code = market.iso.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new Error(`Invalid Paddle country code: ${market.iso}`);
  const group = market.incomeGroup || "not-classified";
  const multiplier = INCOME_MULTIPLIER[group] ?? 1;
  const transactionCurrency = market.transactionCurrency.trim().toUpperCase() || "USD";
  const exchangeRate = transactionCurrency === "USD" ? 1 : market.exchangeRateLcuPerUsd;
  const hasFixedRate = Number.isFinite(exchangeRate) && Number(exchangeRate) > 0;
  const useLocalCurrency = PADDLE_OVERRIDE_CURRENCIES.has(transactionCurrency) && hasFixedRate;
  const currency = useLocalCurrency ? transactionCurrency : "USD";
  const rate = useLocalCurrency ? Number(exchangeRate) : 1;
  const product = BILLING_PRODUCTS[key];
  const monthlyAnchorCents = product.interval === "annual" ? product.usdCents / 10 : product.usdCents;
  if (!Number.isInteger(monthlyAnchorCents)) throw new Error(`Annual USD anchor for ${key} is not exactly 10× its monthly anchor.`);
  const monthlyMinorAmount = Number(usdToMinorAmount(monthlyAnchorCents, rate, multiplier, currency));
  const amount = String(product.interval === "annual" ? monthlyMinorAmount * 10 : monthlyMinorAmount);
  return {
    amount,
    currency,
    minorUnits: CURRENCY_MINOR_UNITS[currency] ?? 2,
    incomeGroup: group,
    incomeMultiplier: multiplier,
    usedLocalCurrency: currency === transactionCurrency && currency !== "USD",
    usedUsdFallback: currency === "USD" && transactionCurrency !== "USD",
  };
}

/** Calculate the exact country override used in Paddle price provisioning. */
export function calculatePaddleCountryPrice(
  key: BillingProductKey,
  country: Pick<PaddlePricingCountry, "iso" | "transaction_currency">,
  incomeGroups: Record<string, string>,
  exchangeRates: Record<string, number>,
): PaddleCountryPrice {
  const code = country.iso.trim().toUpperCase();
  const transactionCurrency = country.transaction_currency?.trim().toUpperCase() || "USD";
  return calculatePaddlePriceForMarket(key, {
    iso: code,
    transactionCurrency,
    incomeGroup: incomeGroups[code] ?? "not-classified",
    exchangeRateLcuPerUsd: transactionCurrency === "USD" ? 1 : exchangeRates[code] ?? null,
  });
}

/**
 * Builds explicit per-country Paddle price overrides from the approved fixed datasets.
 * Every sale-enabled Paddle country receives an override: local currency when both the
 * provider currency and fixed 2025 country FX snapshot support it, otherwise a fixed
 * income-band-adjusted USD price. This prevents Paddle automatic live FX conversion
 * from becoming the displayed fallback price for an uncovered market.
 */
export function buildPaddleUnitPriceOverrides(
  key: BillingProductKey,
  countries: PaddlePricingCountry[],
  income: PaddleIncomeGroups,
  rates: PaddleExchangeRates,
): PaddleOverrideBuildResult {
  if (income.classification !== "FY2027" || rates.year !== 2025) {
    throw new Error("Expected World Bank FY2027 income groups and the fixed 2025 exchange-rate snapshot.");
  }
  const groups = new Map<string, { currency: string; amount: string; countryCodes: string[] }>();
  let localCurrency = 0;
  let usdFallback = 0;
  let excluded = 0;

  for (const country of countries) {
    const code = country.iso?.trim().toUpperCase();
    if (!country.allow_sales || !code || !/^[A-Z]{2}$/.test(code)) {
      excluded += 1;
      continue;
    }
    const price = calculatePaddleCountryPrice(key, country, income.groups, rates.rates);
    const groupKey = `${price.currency}:${price.amount}`;
    const group = groups.get(groupKey) ?? { currency: price.currency, amount: price.amount, countryCodes: [] };
    group.countryCodes.push(code);
    groups.set(groupKey, group);
    if (price.usedLocalCurrency) localCurrency += 1;
    else usdFallback += 1;
  }

  const overrides: PaddleUnitPriceOverride[] = [...groups.values()]
    .sort((a, b) => a.currency.localeCompare(b.currency) || Number(a.amount) - Number(b.amount))
    .map((group) => ({
      country_codes: [...new Set(group.countryCodes)].sort(),
      unit_price: { amount: group.amount, currency_code: group.currency },
    }));

  if (overrides.length > 250) throw new Error(`${key} produced ${overrides.length} Paddle price overrides; the Paddle limit is 250.`);
  const assignedCountries = overrides.reduce((sum, override) => sum + override.country_codes.length, 0);
  const allowedCountries = countries.filter((country) => country.allow_sales && /^[A-Z]{2}$/.test(country.iso ?? "")).length;
  if (assignedCountries !== allowedCountries) {
    throw new Error(`${key}: only ${assignedCountries} of ${allowedCountries} Paddle-allowed countries received an explicit fixed override.`);
  }
  return { overrides, counts: { localCurrency, usdFallback, excluded } };
}
