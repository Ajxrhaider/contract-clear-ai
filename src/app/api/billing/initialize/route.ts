import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import {
  BillingCheckoutError,
  initializeBillingCheckout,
  isBillingProvider,
} from "@/lib/billing-checkout";
import { isBillingProductKey } from "@/lib/billing-catalog";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import { PaystackServiceError } from "@/lib/paystack";

export const runtime = "nodejs";

const CheckoutRequestSchema = z.object({
  productKey: z.string().trim().refine(isBillingProductKey),
  provider: z.string().trim().refine(isBillingProvider),
  email: z.string().trim().email().max(254).optional(),
  teamName: z.string().trim().min(2).max(80).optional(),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    const rateKey = user
      ? `billing-init:user:${String(user._id)}`
      : `billing-init:ip:${getClientAddress(request.headers)}`;
    const limit = checkRateLimit(rateKey, 8, 60 * 60 * 1000);
    if (!limit.allowed) {
      return errorResponse("Too many payment attempts. Please wait before trying again.", 429, "RATE_LIMITED", {
        "Retry-After": String(limit.retryAfterSeconds),
      });
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 16_000) {
      return errorResponse("Payment request is too large.", 413, "REQUEST_TOO_LARGE");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON");
    }
    const parsed = CheckoutRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse("Choose a valid billing item and checkout provider.", 400, "INVALID_PAYMENT_REQUEST");
    }

    const result = await initializeBillingCheckout({
      request: {
        productKey: parsed.data.productKey as Parameters<typeof initializeBillingCheckout>[0]["request"]["productKey"],
        provider: parsed.data.provider as Parameters<typeof initializeBillingCheckout>[0]["request"]["provider"],
        ...(parsed.data.email ? { email: parsed.data.email } : {}),
        ...(parsed.data.teamName ? { teamName: parsed.data.teamName } : {}),
      },
      user: user as Parameters<typeof initializeBillingCheckout>[0]["user"],
    });
    return successResponse(result);
  } catch (error) {
    if (error instanceof BillingCheckoutError) {
      return errorResponse(error.message, error.statusCode, error.code);
    }
    if (error instanceof PaystackServiceError) {
      return errorResponse(error.message, error.statusCode, "PAYMENT_SERVICE_UNAVAILABLE");
    }
    console.error("[ContractClear AI] Billing initialization failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Payment could not be started right now. Please try again shortly.", 502, "PAYMENT_INITIALIZATION_FAILED");
  }
}
