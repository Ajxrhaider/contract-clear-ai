"use client";

import { useState } from "react";
import { AlertCircle, CalendarClock, LoaderCircle } from "lucide-react";
import type { BillingProvider } from "@/lib/billing-catalog";

export function BillingManagementCard({
  scope,
  provider,
  renewalStatus,
  canCancel,
  periodEnd,
  onChanged,
}: {
  scope: "personal" | "team";
  provider: BillingProvider | null;
  renewalStatus: string;
  canCancel: boolean;
  periodEnd: string | null;
  onChanged?: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  async function cancel() {
    if (pending) return;
    const confirmed = window.confirm("Stop the next subscription renewal? Your current paid access will continue through its paid-through date.");
    if (!confirmed) return;
    setPending(true);
    setMessage("");
    setIsError(false);
    try {
      const response = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      const payload = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "Renewal could not be stopped.");
      setMessage(payload.message || "Renewal cancellation was requested.");
      onChanged?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Renewal could not be stopped. Contact support if the issue continues.");
      setIsError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="billing-management-block">
      <div className="billing-status-line">
        <span><CalendarClock size={14} aria-hidden="true" /> {provider ? `${provider === "paddle" ? "Paddle" : "Paystack"} subscription` : "Subscription status"}</span>
        <strong>{renewalStatus === "canceling" ? "Renewal scheduled to stop" : renewalStatus === "canceled" ? "Renewal stopped" : renewalStatus === "past_due" ? "Payment needs attention" : renewalStatus === "action_required" ? "Action required" : renewalStatus === "active" ? "Renews automatically" : "No active renewal"}</strong>
      </div>
      {periodEnd ? <p className="billing-period-note">Current access through {new Date(periodEnd).toLocaleDateString("en-NG", { dateStyle: "medium" })}.</p> : null}
      {canCancel && renewalStatus !== "canceling" && renewalStatus !== "canceled" ? (
        <button type="button" className="button button-secondary button-small" onClick={() => void cancel()} disabled={pending}>
          {pending ? <LoaderCircle size={14} className="spin-icon" aria-hidden="true" /> : <AlertCircle size={14} aria-hidden="true" />}
          {pending ? "Stopping renewal…" : "Stop next renewal"}
        </button>
      ) : null}
      {renewalStatus === "action_required" ? <p className="billing-period-note">The provider could not confirm cancellation automatically. Check provider account settings or contact support to avoid another renewal.</p> : null}
      {message ? <p className={isError ? "billing-management-message is-error" : "billing-management-message"} role={isError ? "alert" : "status"}>{message}</p> : null}
    </div>
  );
}
