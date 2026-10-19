import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import BillingOrder from "@/models/BillingOrder";
import PaymentIntent from "@/models/PaymentIntent";

export const runtime = "nodejs";

const ReferenceSchema = z.string().trim().min(6).max(150).regex(/^[A-Za-z0-9_-]+$/);

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const parsed = ReferenceSchema.safeParse(url.searchParams.get("reference"));
    const provider = url.searchParams.get("provider");
    if (!parsed.success || (provider !== "paystack" && provider !== "paddle")) {
      return errorResponse("A valid payment reference and provider are required.", 400, "INVALID_PAYMENT_REFERENCE");
    }
    const user = await getCurrentUser();
    await connectToDatabase();

    const intent = await PaymentIntent.findOne({ reference: parsed.data, provider }).lean().exec();
    if (intent) {
      if (intent.userId && (!user || String(intent.userId) !== String(user._id))) {
        return errorResponse("Payment status was not found.", 404, "PAYMENT_NOT_FOUND");
      }
      return successResponse({
        provider,
        productKey: intent.productKey,
        status: intent.status,
        expiresAt: intent.expiresAt.toISOString(),
      });
    }

    const order = await BillingOrder.findOne({ provider, providerReference: parsed.data }).lean().exec();
    if (!order || !user || String(order.userId) !== String(user._id)) {
      return errorResponse("Payment status was not found.", 404, "PAYMENT_NOT_FOUND");
    }
    let status = order.status;
    if (status === "pending" && order.expiresAt.getTime() <= Date.now()) {
      await BillingOrder.updateOne({ _id: order._id, status: "pending", expiresAt: { $lte: new Date() } }, { $set: { status: "expired" } }).exec();
      const refreshed = await BillingOrder.findById(order._id).select("status").lean().exec();
      status = refreshed?.status ?? "expired";
    }
    return successResponse({
      provider,
      productKey: order.productKey,
      status,
      paidAt: order.paidAt?.toISOString() ?? null,
      expiresAt: order.expiresAt.toISOString(),
    });
  } catch {
    return errorResponse("Payment status is temporarily unavailable.", 503, "PAYMENT_STATUS_UNAVAILABLE");
  }
}
