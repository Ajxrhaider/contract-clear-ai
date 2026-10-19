"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { initializePaddle, type Paddle, type PaddleEventData } from "@paddle/paddle-js";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { useBillingProvider } from "@/components/billing-provider-state";
import type { BillingProductKey, BillingProvider } from "@/lib/billing-catalog";

interface PendingPayment {
  provider: BillingProvider;
  productKey: BillingProductKey;
  reference: string;
  email?: string;
}

let paddlePromise: Promise<Paddle | undefined> | null = null;

function readPendingPayment(): PendingPayment | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem("ccai.pendingPayment") ?? "null") as Partial<PendingPayment> | null;
    if (!parsed || (parsed.provider !== "paddle" && parsed.provider !== "paystack") || typeof parsed.productKey !== "string" || typeof parsed.reference !== "string") return null;
    return parsed as PendingPayment;
  } catch {
    return null;
  }
}

function onPaddleEvent(event: PaddleEventData): void {
  if (event.name !== "checkout.completed") return;
  const transactionId = (event.data as unknown as { transaction_id?: string } | undefined)?.transaction_id;
  const pending = readPendingPayment();
  if (!transactionId || !pending || pending.provider !== "paddle") return;
  const returnUrl = new URL("/payment/return", window.location.origin);
  returnUrl.searchParams.set("provider", "paddle");
  returnUrl.searchParams.set("productKey", pending.productKey);
  returnUrl.searchParams.set("transactionId", transactionId);
  window.location.assign(returnUrl.toString());
}

async function getPaddle(token: string, environment: "sandbox" | "production"): Promise<Paddle> {
  if (!paddlePromise) {
    paddlePromise = initializePaddle({ token, environment, eventCallback: onPaddleEvent });
  }
  const paddle = await paddlePromise;
  if (!paddle) throw new Error("Paddle checkout could not be loaded. Check your browser connection and try again.");
  return paddle;
}

export function CheckoutButton({
  productKey,
  children,
  className = "button button-primary",
  email,
  teamName,
  provider: providerOverride,
  disabled = false,
}: {
  productKey: BillingProductKey;
  children: ReactNode;
  className?: string;
  email?: string;
  teamName?: string;
  provider?: BillingProvider;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const { provider: selectedProvider } = useBillingProvider();
  const provider = providerOverride ?? selectedProvider;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function beginCheckout() {
    setError("");
    if (productKey !== "guest_scan" && sessionStatus !== "authenticated") {
      router.push(`/sign-in?callbackUrl=${encodeURIComponent("/#plans")}`);
      return;
    }
    if (productKey === "guest_scan" && !email?.trim()) {
      router.push("/workspace?checkout=guest_scan");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/billing/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productKey,
          provider,
          ...(email?.trim() ? { email: email.trim() } : {}),
          ...(teamName?.trim() ? { teamName: teamName.trim() } : {}),
        }),
      });
      const result = (await response.json()) as {
        provider?: BillingProvider;
        productKey?: BillingProductKey;
        reference?: string;
        authorizationUrl?: string;
        transactionId?: string;
        customerEmail?: string;
        clientToken?: string;
        environment?: "sandbox" | "production";
        error?: string;
      };
      if (!response.ok || result.provider !== provider || result.productKey !== productKey) {
        throw new Error(result.error || "Checkout could not be started. Please try again.");
      }

      if (result.provider === "paystack") {
        if (!result.authorizationUrl || !result.reference) throw new Error("Paystack did not return a valid checkout reference.");
        const destination = new URL(result.authorizationUrl);
        if (destination.protocol !== "https:" || !/(^|\.)paystack\.com$/i.test(destination.hostname)) {
          throw new Error("Paystack returned an unsafe checkout address.");
        }
        sessionStorage.setItem("ccai.pendingPayment", JSON.stringify({
          provider: "paystack",
          productKey,
          reference: result.reference,
          email: email?.trim() || session?.user?.email || "",
        } satisfies PendingPayment));
        window.location.assign(destination.toString());
        return;
      }

      if (!result.transactionId || !result.clientToken || !result.environment) {
        throw new Error("Paddle checkout is not configured correctly.");
      }
      sessionStorage.setItem("ccai.pendingPayment", JSON.stringify({
        provider: "paddle",
        productKey,
        reference: result.transactionId,
        email: result.customerEmail || email?.trim() || session?.user?.email || "",
      } satisfies PendingPayment));
      const paddle = await getPaddle(result.clientToken, result.environment);
      const successUrl = new URL("/payment/return", window.location.origin);
      successUrl.searchParams.set("provider", "paddle");
      successUrl.searchParams.set("productKey", productKey);
      paddle.Checkout.open({
        transactionId: result.transactionId,
        ...(result.customerEmail ? { customer: { email: result.customerEmail } } : {}),
        settings: { displayMode: "overlay", successUrl: successUrl.toString() },
      });
      setPending(false);
    } catch (checkoutError) {
      try {
        const stored = readPendingPayment();
        if (stored?.productKey === productKey) sessionStorage.removeItem("ccai.pendingPayment");
      } catch { /* Browser storage is optional. */ }
      setError(checkoutError instanceof Error ? checkoutError.message : "Checkout could not be started.");
      setPending(false);
    }
  }

  return (
    <span className="checkout-control">
      <button className={className} type="button" disabled={disabled || pending || sessionStatus === "loading"} onClick={() => void beginCheckout()}>
        {pending ? <LoaderCircle size={15} className="spin-icon" aria-hidden="true" /> : null}
        {children}
        {!pending ? <ArrowUpRight size={15} aria-hidden="true" /> : null}
      </button>
      {error ? <span className="checkout-error" role="alert">{error}</span> : null}
    </span>
  );
}
