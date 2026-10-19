import { Check } from "lucide-react";
import { CheckoutButton } from "@/components/checkout-button";
import { getCurrentUser } from "@/lib/api-auth";

export async function LifetimePlanCard({ amount }: { amount: string }) {
  let user;
  try {
    user = await getCurrentUser();
  } catch {
    // Fail closed: do not expose Lifetime checkout if account eligibility cannot be verified.
    return null;
  }

  // getCurrentUser() downgrades subscriptions whose paid-through date has passed.
  const eligible = user?.plan === "pro" && Boolean(user.planExpiresAt);
  if (!eligible) return null;

  return (
    <article className="plan-card">
      <h3>Lifetime</h3>
      <p>One-time upgrade available only to active Pro subscribers.</p>
      <div className="plan-price">{amount}<small>one payment</small></div>
      <span className="plan-price-caption">Available to active Pro accounts</span>
      <ul className="plan-list">
        <li><Check size={13} aria-hidden="true" /> 10 full scans per 30 days</li>
        <li><Check size={13} aria-hidden="true" /> Pro features included</li>
        <li><Check size={13} aria-hidden="true" /> Optional report-history Vault</li>
        <li><Check size={13} aria-hidden="true" /> No recurring payment</li>
      </ul>
      <CheckoutButton className="button button-secondary" productKey="lifetime">
        Get Lifetime
      </CheckoutButton>
    </article>
  );
}
