"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";
import { BILLING_PRODUCTS, type BillingProductKey, type PaidPlan, type SubscriptionInterval } from "@/lib/billing-catalog";
import PADDLE_PRICING_MARKETS from "../../data/paddle-pricing-markets.json";
import { calculatePaddlePriceForMarket } from "@/lib/paddle-local-pricing";
import { BillingProviderSelector, useBillingProvider } from "@/components/billing-provider-state";
import { CheckoutButton } from "@/components/checkout-button";

const PLAN_CARDS: Array<{
  id: PaidPlan;
  name: string;
  scans: number;
  description: string;
  bullets: string[];
}> = [
  {
    id: "basic",
    name: "Basic",
    scans: 5,
    description: "For occasional contract reviews.",
    bullets: ["5 full-document scans each month", "Downloadable informational reports", "Standard issue map", "No comparison, Q&A, or Vault"],
  },
  {
    id: "standard",
    name: "Standard",
    scans: 12,
    description: "For independent professionals and growing workloads.",
    bullets: ["12 full-document scans each month", "Downloadable informational reports", "Standard issue map", "No comparison, Q&A, or Vault"],
  },
  {
    id: "plus",
    name: "Plus",
    scans: 30,
    description: "For regular reviews and version changes.",
    bullets: ["30 full-document scans each month", "Compare contract versions", "Downloadable reports", "Grounded Q&A and Vault remain Pro-only"],
  },
  {
    id: "pro",
    name: "Pro",
    scans: 50,
    description: "For frequent contract reviews and deeper follow-up.",
    bullets: ["50 full-document scans each month", "Compare contract versions", "Grounded contract Q&A", "Optional report-history Vault"],
  },
];

const PACKS: Array<{ key: "scan_pack_5" | "scan_pack_10" | "scan_pack_25"; count: number; discount: number }> = [
  { key: "scan_pack_5", count: 5, discount: 10 },
  { key: "scan_pack_10", count: 10, discount: 20 },
  { key: "scan_pack_25", count: 25, discount: 30 },
];

const TEAMS: Array<{ seats: 5 | 10 | 25; discount: 10 | 15 | 20 }> = [
  { seats: 5, discount: 10 },
  { seats: 10, discount: 15 },
  { seats: 25, discount: 20 },
];

type PaddleMarket = { name: string; transactionCurrency: string; incomeGroup: string; exchangeRateLcuPerUsd: number | null };
const PADDLE_MARKETS = PADDLE_PRICING_MARKETS.countries as Record<string, PaddleMarket>;

function selectedPaddleMarket(countryCode: string): PaddleMarket {
  return PADDLE_MARKETS[countryCode] ?? PADDLE_MARKETS.US;
}

function paddlePrice(key: BillingProductKey, countryCode: string) {
  const market = selectedPaddleMarket(countryCode);
  return calculatePaddlePriceForMarket(key, {
    iso: countryCode,
    transactionCurrency: market.transactionCurrency,
    incomeGroup: market.incomeGroup,
    exchangeRateLcuPerUsd: market.exchangeRateLcuPerUsd,
  });
}

function formatAmount(key: BillingProductKey, provider: "paddle" | "paystack", paddleCountry: string): string {
  const product = BILLING_PRODUCTS[key];
  if (provider === "paystack") {
    const amount = product.ngnKobo / 100;
    return `₦${amount.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
  }
  const price = paddlePrice(key, paddleCountry);
  const majorAmount = Number(price.amount) / (10 ** price.minorUnits);
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: price.currency,
    minimumFractionDigits: price.minorUnits,
    maximumFractionDigits: price.minorUnits,
  }).format(majorAmount);
}

function intervalLabel(interval: SubscriptionInterval): string {
  return interval === "annual" ? "/ year" : "/ month";
}

function BillingButton({
  productKey,
  className = "button button-primary",
  children,
  teamName,
}: {
  productKey: BillingProductKey;
  className?: string;
  children: ReactNode;
  teamName?: string;
}) {
  const { provider } = useBillingProvider();
  return <CheckoutButton productKey={productKey} provider={provider} teamName={teamName} className={className}>{children}</CheckoutButton>;
}

export function PricingSection({ lifetimeEligible = false }: { lifetimeEligible?: boolean }) {
  const { provider } = useBillingProvider();
  const [interval, setInterval] = useState<SubscriptionInterval>("monthly");
  const [teamName, setTeamName] = useState("");
  const [paddleCountry, setPaddleCountry] = useState("US");
  const selectedMarket = selectedPaddleMarket(paddleCountry);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const localeRegion = navigator.language.match(/-([A-Za-z]{2})(?:-|$)/)?.[1]?.toUpperCase();
      const preferred = timezone === "Africa/Lagos" ? "NG" : localeRegion;
      if (preferred && Object.prototype.hasOwnProperty.call(PADDLE_MARKETS, preferred)) setPaddleCountry(preferred);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section className="section section-tint" id="plans">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow"><span className="eyebrow-dot" /> Clear, simple access</span>
          <h2>Start with a preview. Pay only when you need more.</h2>
          <p>Every result is informational issue-spotting—not legal advice, a legal approval, or a recommendation to sign.</p>
        </div>

        <div className="billing-controls">
          <BillingProviderSelector />
          {provider === "paddle" ? (
            <label className="billing-country-selector" htmlFor="paddle-price-country">
              <span>Preview the fixed Paddle price for</span>
              <select id="paddle-price-country" className="form-control" value={paddleCountry} onChange={(event) => setPaddleCountry(event.target.value)}>
                {Object.entries(PADDLE_MARKETS)
                  .sort(([, left], [, right]) => left.name.localeCompare(right.name))
                  .map(([code, country]) => <option key={code} value={code}>{country.name} ({code})</option>)}
              </select>
              <small>Preview only. Paddle confirms eligibility and final price from the billing address.</small>
            </label>
          ) : null}
          <div className="billing-interval-control" role="group" aria-label="Subscription billing interval">
            <span>Subscription term</span>
            <div className="billing-interval-buttons">
              <button type="button" aria-pressed={interval === "monthly"} className={interval === "monthly" ? "is-selected" : ""} onClick={() => setInterval("monthly")}>Monthly</button>
              <button type="button" aria-pressed={interval === "annual"} className={interval === "annual" ? "is-selected" : ""} onClick={() => setInterval("annual")}>Annual <small>10× monthly · 12 months</small></button>
            </div>
          </div>
        </div>

        <div className="pricing-grid phase4-plan-grid">
          <article className="plan-card">
            <h3>Free preview</h3>
            <p>Get a first look before you commit.</p>
            <div className="plan-price">Free<small>always</small></div>
            <span className="plan-price-caption">No card required</span>
            <ul className="plan-list">
              <li><Check size={13} aria-hidden="true" /> First 2 pages per scan</li>
              <li><Check size={13} aria-hidden="true" /> Plain-language summary and issue map</li>
              <li><Check size={13} aria-hidden="true" /> Reports expire after 24 hours</li>
              <li><Check size={13} aria-hidden="true" /> No legal approval or verdict</li>
            </ul>
            <Link className="button button-secondary" href="/workspace">Start free</Link>
          </article>

          {PLAN_CARDS.map((plan) => {
            const productKey = `${plan.id}_${interval}` as BillingProductKey;
            return (
              <article className={`plan-card${plan.id === "pro" ? " is-featured" : ""}`} key={plan.id}>
                {plan.id === "pro" ? <span className="plan-badge">Most features</span> : null}
                <h3>{plan.name}</h3>
                <p>{plan.description}</p>
                <div className="plan-price">{formatAmount(productKey, provider, paddleCountry)}<small>{intervalLabel(interval)}</small></div>
                <span className="plan-price-caption">{provider === "paystack" ? "Fixed Nigeria price · Paystack" : `Fixed ${paddlePrice(productKey, paddleCountry).currency} preview · ${selectedMarket.name}`}</span>
                <ul className="plan-list">
                  {plan.bullets.map((bullet) => <li key={bullet}><Check size={13} aria-hidden="true" /> {bullet}</li>)}
                </ul>
                <BillingButton productKey={productKey} className={`button ${plan.id === "pro" ? "button-primary" : "button-secondary"}`}>
                  Choose {plan.name}
                </BillingButton>
              </article>
            );
          })}

          {lifetimeEligible ? (
            <article className="plan-card">
              <h3>Lifetime</h3>
              <p>One-time purchase available only to active Pro subscribers.</p>
              <div className="plan-price">{formatAmount("lifetime", provider, paddleCountry)}<small>one payment</small></div>
              <span className="plan-price-caption">{provider === "paystack" ? "No recurring Lifetime charge" : `Fixed ${paddlePrice("lifetime", paddleCountry).currency} preview · no recurring charge`}</span>
              <ul className="plan-list">
                <li><Check size={13} aria-hidden="true" /> 10 full scans per 30 days</li>
                <li><Check size={13} aria-hidden="true" /> Pro features included</li>
                <li><Check size={13} aria-hidden="true" /> Optional report-history Vault</li>
                <li><Check size={13} aria-hidden="true" /> Pro renewal is scheduled to stop where the provider supports it</li>
              </ul>
              <BillingButton productKey="lifetime" className="button button-secondary">Get Lifetime</BillingButton>
            </article>
          ) : null}
        </div>

        <div className="billing-subsection">
          <div className="billing-subsection-heading">
            <div><span className="eyebrow"><span className="eyebrow-dot" /> Flexible one-time access</span><h3>Individual scans and scan-credit packs</h3></div>
            <span className="billing-currency-note">{provider === "paystack" ? "Nigeria · NGN · Paystack" : `${selectedMarket.name} · ${paddlePrice("guest_scan", paddleCountry).currency} Paddle preview`}</span>
          </div>
          <div className="purchase-grid">
            <article className="purchase-card">
              <div className="purchase-card-top"><strong>One-off scan</strong><span>Pay once</span></div>
              <div className="plan-price">{formatAmount("guest_scan", provider, paddleCountry)}<small>per scan</small></div>
              <p>One full-document scan. No subscription and no account required. An email is needed for the receipt.</p>
              <BillingButton productKey="guest_scan" className="button button-primary">Buy one scan</BillingButton>
            </article>
            {PACKS.map((pack) => (
              <article className="purchase-card" key={pack.key}>
                <div className="purchase-card-top"><strong>{pack.count}-scan pack</strong><span>{pack.discount}% off</span></div>
                <div className="plan-price">{formatAmount(pack.key, provider, paddleCountry)}<small>one payment</small></div>
                <p>{pack.count} full-document scans. Credits are account-bound and expire 12 months after purchase.</p>
                <BillingButton productKey={pack.key} className="button button-secondary">Buy {pack.count} credits</BillingButton>
              </article>
            ))}
          </div>
        </div>

        <div className="billing-subsection team-pricing-section">
          <div className="billing-subsection-heading">
            <div><span className="eyebrow"><span className="eyebrow-dot" /> Shared seat-based usage</span><h3>Team plans</h3><p>50 shared full-document scans per paid seat each month. Quota is pooled across the team.</p></div>
            <label className="team-name-field"><span>Optional team name</span><input className="form-control" maxLength={80} value={teamName} onChange={(event) => setTeamName(event.target.value)} placeholder="Your team name" /></label>
          </div>
          <div className="purchase-grid team-grid">
            {TEAMS.map((team) => {
              const key = `team_${team.seats}_${interval}` as BillingProductKey;
              return (
                <article className="purchase-card" key={team.seats}>
                  <div className="purchase-card-top"><strong>{team.seats} seats</strong><span>{team.discount}% off</span></div>
                  <div className="plan-price">{formatAmount(key, provider, paddleCountry)}<small>{intervalLabel(interval)}</small></div>
                  <p>{team.seats * 50} shared scans/month. Owners can invite and remove existing members from the dashboard.</p>
                  <BillingButton productKey={key} teamName={teamName} className="button button-secondary">Choose {team.seats}-seat team</BillingButton>
                </article>
              );
            })}
          </div>
          <p className="team-entitlement-note">Team plans supply shared scan quota and seats. Comparison, grounded Q&amp;A, and Vault remain governed by the individual account’s plan.</p>
        </div>

        <div className="pricing-note-box">
          <ShieldCheck size={16} aria-hidden="true" />
          <p>
            Paddle prices are provisioned as fixed country overrides from World Bank FY2027 income bands (high 100%, upper-middle 80%, lower-middle 50%, low 35%) and a dated 2025 official-exchange-rate snapshot; the price logic does not fetch live FX. The country selector is a preview only—Paddle confirms its final price and eligibility from the billing address. If a fixed local currency/rate is unavailable, the catalog uses an income-adjusted fixed USD price. The provider’s coverage can change, and checkout is not available in every jurisdiction. Nigeria has separate fixed NGN Paystack prices.
          </p>
        </div>
      </div>
    </section>
  );
}
