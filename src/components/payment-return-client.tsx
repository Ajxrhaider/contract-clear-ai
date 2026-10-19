"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { BadgeCheck, CircleAlert, LoaderCircle } from "lucide-react";
import type { BillingProductKey, BillingProvider } from "@/lib/billing-catalog";

const PRODUCT_KEYS = new Set<string>([
  "guest_scan", "scan_pack_5", "scan_pack_10", "scan_pack_25", "lifetime",
  "basic_monthly", "basic_annual", "standard_monthly", "standard_annual",
  "plus_monthly", "plus_annual", "pro_monthly", "pro_annual",
  "team_5_monthly", "team_5_annual", "team_10_monthly", "team_10_annual",
  "team_25_monthly", "team_25_annual",
]);

type ReturnState = "checking" | "ready" | "active" | "waiting" | "invalid";

interface PendingPayment {
  provider?: BillingProvider;
  productKey?: BillingProductKey;
  reference?: string;
  email?: string;
}

function isProductKey(value: string | null): value is BillingProductKey {
  return Boolean(value && PRODUCT_KEYS.has(value));
}

function isProvider(value: string | null): value is BillingProvider {
  return value === "paddle" || value === "paystack";
}

function productLabel(key: BillingProductKey): string {
  if (key === "guest_scan") return "One-off scan";
  if (key.startsWith("scan_pack_")) return `${key.slice("scan_pack_".length)}-scan credit pack`;
  if (key === "lifetime") return "Lifetime";
  if (key.startsWith("team_")) {
    const [, seats, interval] = key.split("_");
    return `Team · ${seats} seats · ${interval === "annual" ? "annual" : "monthly"}`;
  }
  const [plan, interval] = key.split("_");
  return `${plan[0]?.toUpperCase()}${plan.slice(1)} · ${interval === "annual" ? "annual" : "monthly"}`;
}

export function PaymentReturnClient() {
  const searchParams = useSearchParams();
  const { update: updateSession } = useSession();
  const [state, setState] = useState<ReturnState>("checking");
  const [productKey, setProductKey] = useState<BillingProductKey | null>(null);
  const [provider, setProvider] = useState<BillingProvider | null>(null);
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const queryString = searchParams.toString();

  useEffect(() => {
    let cancelled = false;
    const timers = new Set<number>();
    const bootTimer = window.setTimeout(() => {
      const params = new URLSearchParams(queryString);
      let pending: PendingPayment = {};
      try {
        const stored = sessionStorage.getItem("ccai.pendingPayment");
        if (stored) pending = JSON.parse(stored) as PendingPayment;
      } catch { pending = {}; }

      const currentProduct = isProductKey(params.get("productKey"))
        ? params.get("productKey") as BillingProductKey
        : isProductKey(pending.productKey ?? null) ? pending.productKey as BillingProductKey : null;
      const currentProvider = isProvider(params.get("provider"))
        ? params.get("provider") as BillingProvider
        : isProvider(pending.provider ?? null) ? pending.provider as BillingProvider : null;
      const rawReference = params.get("reference") || params.get("trxref") || params.get("transactionId") || params.get("_ptxn") || "";
      const queryReference = /^[A-Za-z0-9_-]{6,150}$/.test(rawReference) ? rawReference : "";
      const pendingReference = typeof pending.reference === "string" && /^[A-Za-z0-9_-]{6,150}$/.test(pending.reference) ? pending.reference : "";
      const currentReference = queryReference || pendingReference;
      const currentEmail = typeof pending.email === "string" ? pending.email : "";
      if (!currentProduct || !currentProvider || !currentReference) {
        setState("invalid");
        setStatusMessage("We could not find a payment reference in this return. If you completed checkout, reopen your dashboard or start checkout again.");
        return;
      }

      const resolvedProduct = currentProduct as BillingProductKey;
      const resolvedProvider = currentProvider as BillingProvider;
      const resolvedReference = currentReference;
      setProductKey(resolvedProduct);
      setProvider(resolvedProvider);
      setReference(resolvedReference);
      setEmail(currentEmail);
      sessionStorage.setItem("ccai.pendingPayment", JSON.stringify({
        provider: resolvedProvider,
        productKey: resolvedProduct,
        reference: resolvedReference,
        email: currentEmail,
      } satisfies PendingPayment));

      if (resolvedProduct === "guest_scan" && resolvedProvider === "paystack") {
        // The Analyze API verifies this reference directly with Paystack; a redirect is not proof.
        setState("ready");
        return;
      }

      async function refresh(attempt: number) {
        try {
          const response = await fetch(`/api/billing/status?provider=${encodeURIComponent(resolvedProvider)}&reference=${encodeURIComponent(resolvedReference)}`, { cache: "no-store" });
          if (response.ok) {
            const result = (await response.json()) as { status?: string; productKey?: string; error?: string };
            if (result.productKey === resolvedProduct && result.status === "paid") {
              if (!cancelled) {
                setState(resolvedProduct === "guest_scan" ? "ready" : "active");
                setStatusMessage("");
                if (resolvedProduct !== "guest_scan") {
                  sessionStorage.removeItem("ccai.pendingPayment");
                  void updateSession();
                }
              }
              return;
            }
            if (result.status === "failed" || result.status === "expired") {
              if (!cancelled) {
                setState("invalid");
                setStatusMessage("This payment was not completed. You can safely try checkout again from the plans page.");
              }
              return;
            }
          }
        } catch {
          // Webhook processing can be asynchronous. Continue polling before showing a pending state.
        }
        if (attempt >= 8) {
          if (!cancelled) {
            setState("waiting");
            setStatusMessage("The payment provider has not sent a confirmed update yet. You can check the dashboard again shortly; a checkout redirect alone does not activate access.");
          }
          return;
        }
        const timer = window.setTimeout(() => void refresh(attempt + 1), 2_000);
        timers.add(timer);
      }
      void refresh(0);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(bootTimer);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [queryString, updateSession]);

  return (
    <div className="payment-page">
      <section className="payment-card" aria-live="polite">
        {state === "checking" ? (
          <>
            <span className="payment-card-icon"><LoaderCircle className="spin-icon" size={23} /></span>
            <h1>Checking your payment</h1>
            <p>{provider === "paddle" ? "Paddle" : "The payment provider"} is returning you to ContractClear AI. We’re waiting for its signed server-side confirmation.</p>
          </>
        ) : state === "ready" ? (
          <>
            <span className="payment-card-icon"><BadgeCheck size={24} /></span>
            <h1>Continue to your full scan</h1>
            <p>{provider === "paddle" ? "Paddle’s signed payment update has been received." : "Your reference is ready. The Analyze API will verify it directly with Paystack when you submit the document."} A checkout redirect alone does not unlock the scan.</p>
            {email ? <p className="payment-email-note">Receipt email: {email}</p> : null}
            <div className="button-row" style={{ justifyContent: "center" }}>
              <Link className="button button-primary" href="/workspace">Go to workspace</Link>
              <Link className="button button-secondary" href="/">Back home</Link>
            </div>
          </>
        ) : state === "active" ? (
          <>
            <span className="payment-card-icon"><BadgeCheck size={24} /></span>
            <h1>{productKey?.startsWith("team_") ? "Team plan active" : productKey?.startsWith("scan_pack_") ? "Scan credits added" : "Purchase active"}</h1>
            <p>{productKey ? productLabel(productKey) : "Your purchase"} is confirmed by {provider === "paddle" ? "Paddle" : "Paystack"}. {productKey?.startsWith("team_") ? "The shared team seats and quota are available in your dashboard." : productKey?.startsWith("scan_pack_") ? "Your credits are available for full-document scans and expire 12 months after purchase." : "Your account has been updated."}</p>
            <div className="button-row" style={{ justifyContent: "center" }}>
              <Link className="button button-primary" href="/dashboard">Open dashboard</Link>
              <Link className="button button-secondary" href="/workspace">Review a contract</Link>
            </div>
          </>
        ) : state === "waiting" ? (
          <>
            <span className="payment-card-icon"><LoaderCircle className="spin-icon" size={23} /></span>
            <h1>Payment update processing</h1>
            <p>{statusMessage}</p>
            <code className="payment-reference">{reference}</code>
            <div className="button-row" style={{ justifyContent: "center" }}>
              <Link className="button button-primary" href={productKey === "guest_scan" ? "/workspace" : "/dashboard"}>{productKey === "guest_scan" ? "Go to workspace" : "Go to dashboard"}</Link>
              <Link className="button button-secondary" href="/#plans">Plans and checkout</Link>
            </div>
          </>
        ) : (
          <>
            <span className="payment-card-icon payment-icon-warning"><CircleAlert size={24} /></span>
            <h1>Payment not confirmed</h1>
            <p>{statusMessage || "We could not confirm this payment. If you completed checkout, contact support with the reference below."}</p>
            {reference ? <code className="payment-reference">{reference}</code> : null}
            <Link className="button button-primary" href={productKey === "guest_scan" ? "/workspace" : "/dashboard"}>{productKey === "guest_scan" ? "Return to workspace" : "Go to dashboard"}</Link>
          </>
        )}
      </section>
    </div>
  );
}
