import { config } from "dotenv";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  BILLING_PRODUCTS,
  BILLING_PRODUCT_KEYS,
  type BillingProductKey,
} from "@/lib/billing-catalog";
import {
  buildPaddleUnitPriceOverrides,
  type PaddleExchangeRates,
  type PaddleIncomeGroups,
  type PaddlePricingCountry,
} from "@/lib/paddle-local-pricing";

config({ path: resolve(process.cwd(), ".env.local"), quiet: true });
config({ path: resolve(process.cwd(), ".env"), quiet: true });

interface PaddleCountry extends PaddlePricingCountry {
  printable_name?: string;
}
interface PaddleEntity<T> {
  data: T;
  error?: { code?: string; detail?: string; message?: string };
}
interface PaddleProduct {
  id: string;
}
interface PaddlePrice {
  id: string;
}
interface CatalogRecord {
  productId: string;
  priceId: string;
}
interface CatalogState {
  environment: "sandbox" | "production";
  products: Partial<Record<BillingProductKey, CatalogRecord>>;
}

function statePathFor(environment: "sandbox" | "production"): string {
  return resolve(process.cwd(), `.paddle-catalog.${environment}.generated.json`);
}

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required. Set it locally in .env.local; never paste it into chat.`);
  return value;
}

function getEnvironment(): "sandbox" | "production" {
  const raw = (process.env.PADDLE_ENVIRONMENT || process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT || "sandbox").trim().toLowerCase();
  if (raw !== "sandbox" && raw !== "production") {
    throw new Error("PADDLE_ENVIRONMENT must be sandbox or production.");
  }
  return raw;
}

function readEntityId<T extends { id: string }>(entity: PaddleEntity<T>, label: string): string {
  if (!entity?.data?.id) {
    const detail = entity?.error?.detail || entity?.error?.message || "The provider returned no entity ID.";
    throw new Error(`${label} failed: ${detail}`);
  }
  return entity.data.id;
}

async function paddleRequest<T>(
  apiBase: string,
  apiKey: string,
  pathname: string,
  init?: RequestInit,
): Promise<PaddleEntity<T>> {
  const response = await fetch(`${apiBase}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const body = await response.json().catch(() => null) as PaddleEntity<T> | null;
  if (!response.ok) {
    const detail = body?.error?.detail || body?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Paddle ${init?.method ?? "GET"} ${pathname} failed: ${detail}`);
  }
  if (!body) throw new Error(`Paddle ${init?.method ?? "GET"} ${pathname} returned invalid JSON.`);
  return body;
}

async function readJson<T>(path: string): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error instanceof Error ? error.message : "invalid file"}`, { cause: error });
  }
}

async function loadState(environment: "sandbox" | "production"): Promise<CatalogState> {
  const path = statePathFor(environment);
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { environment, products: {} };
    throw new Error(`Cannot read local Paddle catalog state at ${path}: ${error instanceof Error ? error.message : "unknown error"}`, { cause: error });
  }

  let stored: CatalogState;
  try {
    stored = JSON.parse(content) as CatalogState;
  } catch (error) {
    throw new Error(`Local Paddle catalog state at ${path} is not valid JSON; refusing to create duplicate catalog items.`, { cause: error });
  }
  if (stored.environment !== environment || !stored.products || typeof stored.products !== "object") {
    throw new Error(`Local Paddle catalog state at ${path} is invalid or belongs to a different environment; refusing to create duplicate catalog items.`);
  }
  return { environment, products: stored.products };
}

async function saveState(state: CatalogState): Promise<void> {
  await writeFile(statePathFor(state.environment), `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

function descriptionFor(key: BillingProductKey): string {
  const product = BILLING_PRODUCTS[key];
  switch (product.kind) {
    case "single_scan": return "One full-document informational contract scan. No recurring charge.";
    case "scan_pack": return `${product.scanCredits} full-document scan credits. Credits expire 12 months after purchase.`;
    case "lifetime": return "Lifetime access for active Pro subscribers, with 10 full-document scans per 30 days.";
    case "subscription": return `${product.plan} ${product.interval} subscription for informational contract reviews.`;
    case "team_subscription": return `Shared team scan plan for ${product.seats} seats, with 50 pooled scans per paid seat each month.`;
  }
}

function priceName(key: BillingProductKey): string {
  return BILLING_PRODUCTS[key].name;
}

async function main(): Promise<void> {
  const apiKey = requiredEnvironment("PADDLE_API_KEY");
  const environment = getEnvironment();
  const apiBase = environment === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
  const income = await readJson<PaddleIncomeGroups>(resolve(process.cwd(), "data/world-bank-fy2027-income-groups.json"));
  const rates = await readJson<PaddleExchangeRates>(resolve(process.cwd(), "data/world-bank-2025-usd-exchange-rates.json"));
  if (income.classification !== "FY2027" || rates.year !== 2025) {
    throw new Error("This script expects the approved World Bank FY2027 income groups and the fixed 2025 exchange-rate snapshot.");
  }
  const currentDate = new Date().toISOString().slice(0, 10);
  if (currentDate < income.effectiveFrom || currentDate > income.effectiveTo) {
    console.warn(`Warning: the FY2027 income classification is effective ${income.effectiveFrom} through ${income.effectiveTo}; the current date is ${currentDate}. Reconfirm the approved pricing bands before provisioning.`);
  }

  const countriesResult = await paddleRequest<PaddleCountry[]>(apiBase, apiKey, "/countries");
  const countries = countriesResult.data;
  if (!Array.isArray(countries) || !countries.length) throw new Error("Paddle did not return a country coverage list.");
  const allowed = countries.filter((country) => country.allow_sales);
  const state = await loadState(environment);
  const changedKeys: BillingProductKey[] = [];

  for (const key of BILLING_PRODUCT_KEYS) {
    const existing = state.products[key];
    if (existing?.productId && existing.priceId) {
      console.log(`Skipping ${key}; a ${environment} product and price are already recorded locally.`);
      continue;
    }

    let productId = existing?.productId;
    if (!productId) {
      const created = await paddleRequest<PaddleProduct>(apiBase, apiKey, "/products", {
        method: "POST",
        body: JSON.stringify({
          name: priceName(key),
          description: descriptionFor(key),
          tax_category: "saas",
          custom_data: { application: "contract-clear-ai", billingProductKey: key },
        }),
      });
      productId = readEntityId(created, `Product ${key}`);
      state.products[key] = { productId, priceId: "" };
      await saveState(state);
      console.log(`Created Paddle product ${key}.`);
    }

    const product = BILLING_PRODUCTS[key];
    const { overrides, counts } = buildPaddleUnitPriceOverrides(key, allowed, income, rates);
    const billingCycle = product.interval === "annual"
      ? { interval: "year", frequency: 1 }
      : product.interval === "monthly" ? { interval: "month", frequency: 1 } : null;
    const createdPrice = await paddleRequest<PaddlePrice>(apiBase, apiKey, "/prices", {
      method: "POST",
      body: JSON.stringify({
        product_id: productId,
        name: priceName(key),
        description: descriptionFor(key),
        billing_cycle: billingCycle,
        tax_mode: "account_setting",
        unit_price: { amount: String(product.usdCents), currency_code: "USD" },
        unit_price_overrides: overrides,
        custom_data: {
          application: "contract-clear-ai",
          billingProductKey: key,
          incomeClassification: "World Bank FY2027",
          exchangeRateYear: 2025,
          exchangeRateRetrievedOn: rates.retrievedOn,
        },
      }),
    });
    const priceId = readEntityId(createdPrice, `Price ${key}`);
    state.products[key] = { productId, priceId };
    await saveState(state);
    changedKeys.push(key);
    console.log(`Created ${key}: ${overrides.length} fixed country/group overrides (${counts.localCurrency} country/currency local, ${counts.usdFallback} fixed USD fallback).`);
  }

  console.log("\nPaddle runtime price IDs (copy to the local .env.local or Vercel Environment Variables):");
  for (const key of BILLING_PRODUCT_KEYS) {
    const priceId = state.products[key]?.priceId;
    if (priceId) console.log(`PADDLE_PRICE_${key.toUpperCase()}=${priceId}`);
  }
  if (changedKeys.length === 0) console.log("No Paddle products or prices were created in this run.");
  console.log(`\nLocal catalog state is stored in ${statePathFor(environment)}. Keep that file out of Git; it is used only to avoid duplicate catalog creation.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Paddle catalog provisioning failed.");
  process.exitCode = 1;
});
