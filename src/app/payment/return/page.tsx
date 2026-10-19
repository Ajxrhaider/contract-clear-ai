import { Suspense } from "react";
import { PaymentReturnClient } from "@/components/payment-return-client";

export const dynamic = "force-dynamic";

export default function PaymentReturnPage() {
  return (
    <Suspense fallback={<div className="payment-page"><div className="payment-card">Checking payment status…</div></div>}>
      <PaymentReturnClient />
    </Suspense>
  );
}
