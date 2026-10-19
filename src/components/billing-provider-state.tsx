"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Globe2, Landmark } from "lucide-react";
import type { BillingProvider } from "@/lib/billing-catalog";

interface BillingProviderContextValue {
  provider: BillingProvider;
  setProvider: (provider: BillingProvider) => void;
}

const BillingProviderContext = createContext<BillingProviderContextValue | null>(null);

export function BillingProviderState({ children }: { children: ReactNode }) {
  const [provider, setProviderState] = useState<BillingProvider>("paddle");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem("ccai.billingProvider");
        if (saved === "paystack" || saved === "paddle") {
          setProviderState(saved);
          return;
        }
      } catch {
        // Browser storage may be disabled; use a locale-only default below.
      }
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const locale = navigator.language.toLowerCase();
      if (timezone === "Africa/Lagos" || locale.endsWith("-ng")) setProviderState("paystack");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const value = useMemo<BillingProviderContextValue>(() => ({
    provider,
    setProvider(next) {
      setProviderState(next);
      try { localStorage.setItem("ccai.billingProvider", next); } catch { /* Persisting preference is optional. */ }
    },
  }), [provider]);

  return <BillingProviderContext.Provider value={value}>{children}</BillingProviderContext.Provider>;
}

export function useBillingProvider(): BillingProviderContextValue {
  const value = useContext(BillingProviderContext);
  if (!value) throw new Error("BillingProviderState is missing from the app provider tree.");
  return value;
}

export function BillingProviderSelector() {
  const { provider, setProvider } = useBillingProvider();
  return (
    <fieldset className="billing-provider-selector">
      <legend>Choose the checkout region</legend>
      <label className={provider === "paddle" ? "billing-provider-option is-selected" : "billing-provider-option"}>
        <input type="radio" name="billing-provider" value="paddle" checked={provider === "paddle"} onChange={() => setProvider("paddle")} />
        <Globe2 size={17} aria-hidden="true" />
        <span><strong>International · Paddle</strong><small>Fixed local-price overrides where supported</small></span>
      </label>
      <label className={provider === "paystack" ? "billing-provider-option is-selected" : "billing-provider-option"}>
        <input type="radio" name="billing-provider" value="paystack" checked={provider === "paystack"} onChange={() => setProvider("paystack")} />
        <Landmark size={17} aria-hidden="true" />
        <span><strong>Nigeria · Paystack</strong><small>Fixed NGN prices</small></span>
      </label>
    </fieldset>
  );
}
