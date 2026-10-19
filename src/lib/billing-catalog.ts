export type PaidPlan = "basic" | "standard" | "plus" | "pro";
export type SubscriptionInterval = "monthly" | "annual";
export type BillingProvider = "paystack" | "paddle";
export type PlanFeature = "comparison" | "groundedQna" | "vault";

export interface PlanEntitlements {
  scanQuota: number;
  comparison: boolean;
  groundedQna: boolean;
  vault: boolean;
}

export const PLAN_ENTITLEMENTS: Record<PaidPlan | "lifetime", PlanEntitlements> = {
  basic: { scanQuota: 5, comparison: false, groundedQna: false, vault: false },
  standard: { scanQuota: 12, comparison: false, groundedQna: false, vault: false },
  plus: { scanQuota: 30, comparison: true, groundedQna: false, vault: false },
  pro: { scanQuota: 50, comparison: true, groundedQna: true, vault: true },
  lifetime: { scanQuota: 10, comparison: true, groundedQna: true, vault: true },
};

export type BillingProductKey =
  | "guest_scan"
  | "scan_pack_5"
  | "scan_pack_10"
  | "scan_pack_25"
  | "lifetime"
  | "basic_monthly"
  | "basic_annual"
  | "standard_monthly"
  | "standard_annual"
  | "plus_monthly"
  | "plus_annual"
  | "pro_monthly"
  | "pro_annual"
  | "team_5_monthly"
  | "team_5_annual"
  | "team_10_monthly"
  | "team_10_annual"
  | "team_25_monthly"
  | "team_25_annual";

export type BillingProductKind = "single_scan" | "scan_pack" | "lifetime" | "subscription" | "team_subscription";

export interface BillingProduct {
  key: BillingProductKey;
  name: string;
  kind: BillingProductKind;
  usdCents: number;
  ngnKobo: number;
  plan?: PaidPlan;
  interval?: SubscriptionInterval;
  scanCredits?: 5 | 10 | 25;
  seats?: 5 | 10 | 25;
  teamDiscountPercent?: 10 | 15 | 20;
}

const product = <T extends BillingProduct>(value: T): T => value;

export const BILLING_PRODUCTS: Record<BillingProductKey, BillingProduct> = {
  guest_scan: product({ key: "guest_scan", name: "One-off full-document scan", kind: "single_scan", usdCents: 299, ngnKobo: 150_000 }),
  scan_pack_5: product({ key: "scan_pack_5", name: "5-scan credit pack", kind: "scan_pack", usdCents: 1_349, ngnKobo: 675_000, scanCredits: 5 }),
  scan_pack_10: product({ key: "scan_pack_10", name: "10-scan credit pack", kind: "scan_pack", usdCents: 2_399, ngnKobo: 1_200_000, scanCredits: 10 }),
  scan_pack_25: product({ key: "scan_pack_25", name: "25-scan credit pack", kind: "scan_pack", usdCents: 5_249, ngnKobo: 2_625_000, scanCredits: 25 }),
  lifetime: product({ key: "lifetime", name: "Lifetime", kind: "lifetime", usdCents: 19_990, ngnKobo: 8_000_000 }),
  basic_monthly: product({ key: "basic_monthly", name: "Basic monthly", kind: "subscription", usdCents: 499, ngnKobo: 200_000, plan: "basic", interval: "monthly" }),
  basic_annual: product({ key: "basic_annual", name: "Basic annual", kind: "subscription", usdCents: 4_990, ngnKobo: 2_000_000, plan: "basic", interval: "annual" }),
  standard_monthly: product({ key: "standard_monthly", name: "Standard monthly", kind: "subscription", usdCents: 649, ngnKobo: 250_000, plan: "standard", interval: "monthly" }),
  standard_annual: product({ key: "standard_annual", name: "Standard annual", kind: "subscription", usdCents: 6_490, ngnKobo: 2_500_000, plan: "standard", interval: "annual" }),
  plus_monthly: product({ key: "plus_monthly", name: "Plus monthly", kind: "subscription", usdCents: 849, ngnKobo: 350_000, plan: "plus", interval: "monthly" }),
  plus_annual: product({ key: "plus_annual", name: "Plus annual", kind: "subscription", usdCents: 8_490, ngnKobo: 3_500_000, plan: "plus", interval: "annual" }),
  pro_monthly: product({ key: "pro_monthly", name: "Pro monthly", kind: "subscription", usdCents: 999, ngnKobo: 400_000, plan: "pro", interval: "monthly" }),
  pro_annual: product({ key: "pro_annual", name: "Pro annual", kind: "subscription", usdCents: 9_990, ngnKobo: 4_000_000, plan: "pro", interval: "annual" }),
  team_5_monthly: product({ key: "team_5_monthly", name: "Team · 5 seats · monthly", kind: "team_subscription", usdCents: 4_499, ngnKobo: 1_800_000, interval: "monthly", seats: 5, teamDiscountPercent: 10 }),
  team_5_annual: product({ key: "team_5_annual", name: "Team · 5 seats · annual", kind: "team_subscription", usdCents: 44_990, ngnKobo: 18_000_000, interval: "annual", seats: 5, teamDiscountPercent: 10 }),
  team_10_monthly: product({ key: "team_10_monthly", name: "Team · 10 seats · monthly", kind: "team_subscription", usdCents: 8_499, ngnKobo: 3_400_000, interval: "monthly", seats: 10, teamDiscountPercent: 15 }),
  team_10_annual: product({ key: "team_10_annual", name: "Team · 10 seats · annual", kind: "team_subscription", usdCents: 84_990, ngnKobo: 34_000_000, interval: "annual", seats: 10, teamDiscountPercent: 15 }),
  team_25_monthly: product({ key: "team_25_monthly", name: "Team · 25 seats · monthly", kind: "team_subscription", usdCents: 19_999, ngnKobo: 8_000_000, interval: "monthly", seats: 25, teamDiscountPercent: 20 }),
  team_25_annual: product({ key: "team_25_annual", name: "Team · 25 seats · annual", kind: "team_subscription", usdCents: 199_990, ngnKobo: 80_000_000, interval: "annual", seats: 25, teamDiscountPercent: 20 }),
};

export const BILLING_PRODUCT_KEYS = Object.keys(BILLING_PRODUCTS) as BillingProductKey[];
export const SUBSCRIPTION_PRODUCT_KEYS = BILLING_PRODUCT_KEYS.filter((key) => {
  const kind = BILLING_PRODUCTS[key].kind;
  return kind === "subscription" || kind === "team_subscription";
});

export function isBillingProductKey(value: unknown): value is BillingProductKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(BILLING_PRODUCTS, value);
}

export function getBillingProduct(key: BillingProductKey): BillingProduct {
  return BILLING_PRODUCTS[key];
}

export function getProductAmount(key: BillingProductKey, currency: "USD" | "NGN"): number {
  return currency === "NGN" ? BILLING_PRODUCTS[key].ngnKobo : BILLING_PRODUCTS[key].usdCents;
}

export function getPaddlePriceEnvironmentName(key: BillingProductKey): string {
  return `PADDLE_PRICE_${key.toUpperCase()}`;
}

export function getPaddlePriceId(key: BillingProductKey): string | null {
  const value = process.env[getPaddlePriceEnvironmentName(key)]?.trim();
  return value && /^pri_[a-z\d]+$/i.test(value) ? value : null;
}

export function getPaystackPlanEnvironmentName(key: BillingProductKey): string | null {
  const current = BILLING_PRODUCTS[key];
  if (current.kind !== "subscription" && current.kind !== "team_subscription") return null;
  const name = key.toUpperCase();
  return `PAYSTACK_PLAN_${name}_CODE`;
}

export function getPaystackPlanCode(key: BillingProductKey): string | null {
  const envName = getPaystackPlanEnvironmentName(key);
  if (!envName) return null;
  const configured = process.env[envName]?.trim();
  if (configured && !/^PLN_(?:your|replace|example)/i.test(configured)) return configured;

  // Preserve compatibility with Phase 3 Basic/Pro monthly plan-code names during migration.
  if (key === "basic_monthly") {
    const legacy = process.env.PAYSTACK_PLAN_BASIC_CODE?.trim();
    if (legacy && !/^PLN_(?:your|replace|example)/i.test(legacy)) return legacy;
  }
  if (key === "pro_monthly") {
    const legacy = process.env.PAYSTACK_PLAN_PRO_CODE?.trim();
    if (legacy && !/^PLN_(?:your|replace|example)/i.test(legacy)) return legacy;
  }
  return null;
}

export function addCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDayOfTargetMonth = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth));
  return result;
}

export function addCalendarYears(date: Date, years: number): Date {
  const result = new Date(date);
  const month = result.getUTCMonth();
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCFullYear(result.getUTCFullYear() + years);
  result.setUTCMonth(month);
  const lastDayOfTargetMonth = new Date(Date.UTC(result.getUTCFullYear(), month + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDayOfTargetMonth));
  return result;
}

export function getQuotaPeriodEnd(plan: string, start: Date): Date {
  return plan === "lifetime" ? new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000) : addCalendarMonths(start, 1);
}

export function getSubscriptionPeriodEnd(interval: SubscriptionInterval, start: Date): Date {
  return interval === "annual" ? addCalendarYears(start, 1) : addCalendarMonths(start, 1);
}

export function getCreditExpiry(start: Date): Date {
  return addCalendarYears(start, 1);
}

export function planHasFeature(plan: string | null | undefined, feature: PlanFeature): boolean {
  if (plan !== "basic" && plan !== "standard" && plan !== "plus" && plan !== "pro" && plan !== "lifetime") return false;
  return PLAN_ENTITLEMENTS[plan][feature];
}

export function isPaidSubscriptionProduct(key: BillingProductKey): boolean {
  return BILLING_PRODUCTS[key].kind === "subscription" || BILLING_PRODUCTS[key].kind === "team_subscription";
}
