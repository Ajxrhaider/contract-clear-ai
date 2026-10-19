import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

interface CurrencyCountrySnapshot {
  iso: string;
  name: string;
  transactionCurrency: string;
  allowSales: boolean;
}
interface CountrySnapshot {
  retrievedOn: string;
  source: string;
  countries: CurrencyCountrySnapshot[];
}
interface IncomeGroups {
  classification: string;
  effectiveFrom: string;
  effectiveTo: string;
  groups: Record<string, string>;
}
interface ExchangeRates {
  year: number;
  lastUpdated: string;
  retrievedOn: string;
  source: string;
  rates: Record<string, number>;
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8")) as T;
}

async function main(): Promise<void> {
  const root = process.cwd();
  const countrySnapshotPath = resolve(root, "data/paddle-countries-2026-10-19.json");
  const [countrySnapshot, income, rates] = await Promise.all([
    readJson<CountrySnapshot>(countrySnapshotPath),
    readJson<IncomeGroups>(resolve(root, "data/world-bank-fy2027-income-groups.json")),
    readJson<ExchangeRates>(resolve(root, "data/world-bank-2025-usd-exchange-rates.json")),
  ]);
  const countries = Object.fromEntries(countrySnapshot.countries
    .filter((country) => country.allowSales && /^[A-Z]{2}$/.test(country.iso))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((country) => [country.iso, {
      name: country.name,
      transactionCurrency: country.transactionCurrency,
      incomeGroup: income.groups[country.iso] ?? "not-classified",
      exchangeRateLcuPerUsd: country.transactionCurrency === "USD" ? 1 : rates.rates[country.iso] ?? null,
    }]));

  const output = {
    generatedOn: countrySnapshot.retrievedOn,
    providerCountrySource: countrySnapshot.source,
    providerCountrySnapshot: "data/paddle-countries-2026-10-19.json",
    incomeClassification: income.classification,
    incomeEffectiveFrom: income.effectiveFrom,
    incomeEffectiveTo: income.effectiveTo,
    exchangeRateYear: rates.year,
    exchangeRateRetrievedOn: rates.retrievedOn,
    exchangeRateSource: rates.source,
    countryCount: Object.keys(countries).length,
    countries,
  };
  const outputPath = resolve(root, "data/paddle-pricing-markets.json");
  await writeFile(outputPath, `${JSON.stringify(output)}\n`);
  console.log(`Wrote ${outputPath} with ${output.countryCount} Paddle-allowed country records using fixed World Bank inputs.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Price-market preview generation failed.");
  process.exitCode = 1;
});
