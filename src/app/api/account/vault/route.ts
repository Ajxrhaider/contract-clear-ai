import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isProOrLifetime } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import ContractReport from "@/models/ContractReport";
import User from "@/models/User";

export const runtime = "nodejs";

const VAULT_CONSENT_VERSION = "2026-10-19-v1";

const VaultPreferenceSchema = z.object({
  enabled: z.boolean(),
  consent: z.literal(true).optional(),
});

export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to change Vault settings.", 401, "AUTHENTICATION_REQUIRED");
    if (!isProOrLifetime(user.plan)) {
      return errorResponse("Report-history Vault is available on Pro and Lifetime plans.", 403, "PRO_PLAN_REQUIRED");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON");
    }
    const parsed = VaultPreferenceSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse("Confirm the storage notice before enabling Vault.", 400, "CONSENT_REQUIRED");
    }
    if (parsed.data.enabled && parsed.data.consent !== true) {
      return errorResponse("Explicit Vault consent is required to keep report history.", 400, "CONSENT_REQUIRED");
    }
    if (parsed.data.enabled && process.env.CONTRACT_VAULT_ENABLED !== "true") {
      return errorResponse("Vault storage is not enabled for this deployment.", 503, "VAULT_DISABLED");
    }

    await connectToDatabase();
    const preferenceUpdate: Record<string, unknown> = { contractVaultEnabled: parsed.data.enabled };
    if (parsed.data.enabled) {
      preferenceUpdate.contractVaultConsentAt = new Date();
      preferenceUpdate.contractVaultConsentVersion = VAULT_CONSENT_VERSION;
    }
    const updated = await User.findOneAndUpdate(
      { _id: user._id, plan: { $in: ["pro", "lifetime"] } },
      { $set: preferenceUpdate },
      { returnDocument: "after" },
    ).exec();
    if (!updated) return errorResponse("The account plan changed. Refresh and try again.", 409, "PLAN_CHANGED");

    if (!parsed.data.enabled) {
      try {
        await ContractReport.deleteMany({ userId: user._id, expireAt: null }).exec();
      } catch (deletionError) {
        // Keep the preference visibly on if history could not be deleted, so the user can retry.
        await User.updateOne(
          { _id: user._id, contractVaultEnabled: false },
          { $set: { contractVaultEnabled: true } },
        ).exec();
        throw deletionError;
      }
    }

    return successResponse({
      enabled: updated.contractVaultEnabled,
      message: parsed.data.enabled
        ? "Vault is enabled. New structured reports will be retained until you delete them or turn Vault off."
        : "Vault is off. Persisted Vault reports were deleted; new reports will expire after 24 hours.",
    });
  } catch (error) {
    console.error("[ContractClear AI] Vault preference update failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Vault settings could not be updated right now.", 503, "VAULT_UPDATE_FAILED");
  }
}
