import { Environment, Paddle } from "@paddle/paddle-node-sdk";
import type { BillingProductKey } from "@/lib/billing-catalog";

let paddleClient: Paddle | null = null;

export function getPaddleEnvironment(): Environment {
  return process.env.PADDLE_ENVIRONMENT?.trim().toLowerCase() === "production"
    ? Environment.production
    : Environment.sandbox;
}

export function getPaddleClient(): Paddle {
  if (paddleClient) return paddleClient;
  const apiKey = process.env.PADDLE_API_KEY?.trim();
  if (!apiKey) throw new Error("Paddle is not configured on the server.");
  paddleClient = new Paddle(apiKey, { environment: getPaddleEnvironment() });
  return paddleClient;
}

export function getPaddleWebhookSecret(): string | null {
  const secret = process.env.PADDLE_WEBHOOK_SECRET?.trim();
  return secret || null;
}

export function getPaddleClientToken(): string | null {
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim();
  return token || null;
}

export async function createPaddleTransaction(input: {
  productKey: BillingProductKey;
  priceId: string;
  customData: Record<string, unknown>;
}): Promise<{ id: string; status: string }> {
  const transaction = await getPaddleClient().transactions.create({
    items: [{ priceId: input.priceId, quantity: 1 }],
    collectionMode: "automatic",
    customData: input.customData,
  });
  return { id: transaction.id, status: String(transaction.status) };
}

export async function schedulePaddleCancellation(subscriptionId: string): Promise<{
  currentPeriodEnd: Date | null;
  status: string;
}> {
  const subscription = await getPaddleClient().subscriptions.cancel(subscriptionId, {
    effectiveFrom: "next_billing_period",
  });
  const end = subscription.currentBillingPeriod?.endsAt;
  const parsed = end ? new Date(end) : null;
  return {
    currentPeriodEnd: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
    status: String(subscription.status),
  };
}
