import { NextResponse } from "next/server";
import { getCurrentUser, isComparisonPlan } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { ContractSelectionSchema } from "@/lib/contract-catalog";
import {
  DocumentExtractionError,
  extractContractDocument,
  formatPagesAsDocumentText,
  getMaxUploadBytes,
} from "@/lib/document-extractor";
import { compareContractVersions } from "@/lib/gemini";
import { isProviderTimeoutError } from "@/lib/ai-timeout";
import { checkRateLimit } from "@/lib/rate-limit";
import { reservePlanScan, releasePlanScan, type PlanScanReservation } from "@/lib/plan-access";
import { restorePii, scrubPii } from "@/lib/pii-scrubber";
import { readBoundedFormData, RequestBodyLimitError } from "@/lib/bounded-form-data";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_COMPARE_TEXT_CHARS = (() => {
  const configured = Number.parseInt(process.env.AI_MAX_INPUT_CHARS ?? "150000", 10);
  return Number.isFinite(configured) && configured > 0 ? Math.min(configured, 500_000) : 150_000;
})();

function requireFile(formData: FormData, fieldName: string): File {
  const value = formData.get(fieldName);
  if (!(value instanceof File)) {
    throw new DocumentExtractionError(`Upload both versions of the contract. Missing ${fieldName}.`, 400, "BOTH_FILES_REQUIRED");
  }
  return value;
}

export async function POST(request: Request): Promise<NextResponse> {
  let reservation: PlanScanReservation | null = null;
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in with a Plus, Pro, or Lifetime account to compare contract versions.", 401, "AUTHENTICATION_REQUIRED");
    if (!isComparisonPlan(user.plan)) {
      return errorResponse("Version comparison is available on Plus, Pro, and Lifetime plans.", 403, "COMPARISON_PLAN_REQUIRED");
    }

    const rateLimit = checkRateLimit(`compare:user:${String(user._id)}`, 15, 10 * 60 * 1000);
    if (!rateLimit.allowed) {
      return errorResponse("Too many comparison requests. Please wait and try again.", 429, "RATE_LIMITED", {
        "Retry-After": String(rateLimit.retryAfterSeconds),
      });
    }

    let formData: FormData;
    try {
      formData = await readBoundedFormData(request, 2 * getMaxUploadBytes() + 128_000);
    } catch (error) {
      if (error instanceof RequestBodyLimitError) {
        return errorResponse("The combined upload is too large. Use smaller PDF or DOCX files.", 413, "REQUEST_TOO_LARGE");
      }
      return errorResponse("The comparison upload could not be read.", 400, "INVALID_MULTIPART");
    }

    const selection = ContractSelectionSchema.safeParse({
      contractType: formData.get("contractType"),
      jurisdiction: formData.get("jurisdiction"),
    });
    if (!selection.success) {
      return errorResponse("Select a contract type and governing jurisdiction.", 400, "INVALID_SELECTION");
    }

    const fileV1 = requireFile(formData, "fileV1");
    const fileV2 = requireFile(formData, "fileV2");
    reservation = await reservePlanScan(user);
    if (!reservation) {
      return errorResponse(
        "Your monthly scan/comparison quota has been used. Renew or upgrade your plan to continue.",
        402,
        "SCAN_QUOTA_EXCEEDED",
      );
    }

    const [version1, version2] = await Promise.all([
      extractContractDocument(fileV1),
      extractContractDocument(fileV2),
    ]);
    const textV1 = formatPagesAsDocumentText(version1.pages);
    const textV2 = formatPagesAsDocumentText(version2.pages);
    if (textV1.length + textV2.length > MAX_COMPARE_TEXT_CHARS) {
      throw new DocumentExtractionError(
        `The combined extracted text exceeds the ${MAX_COMPARE_TEXT_CHARS.toLocaleString()}-character comparison limit.`,
        413,
        "AI_INPUT_TOO_LARGE",
      );
    }

    // Distinct namespaces make PII restoration unambiguous across the two versions.
    const scrubbedV1 = scrubPii(textV1, "VERSION1");
    const scrubbedV2 = scrubPii(textV2, "VERSION2");
    const comparison = await compareContractVersions({
      contractV1: scrubbedV1.text,
      contractV2: scrubbedV2.text,
      contractType: selection.data.contractType,
      jurisdiction: selection.data.jurisdiction,
    });
    const restoredComparison = restorePii(comparison, {
      ...scrubbedV1.tokenMap,
      ...scrubbedV2.tokenMap,
    });

    return successResponse({
      comparison: restoredComparison,
      fileNameV1: version1.fileName,
      fileNameV2: version2.fileName,
      pageCountV1: version1.pageCount,
      pageCountV2: version2.pageCount,
      pageCountV1Estimated: version1.pageCountEstimated,
      pageCountV2Estimated: version2.pageCountEstimated,
    });
  } catch (error) {
    await releasePlanScan(reservation).catch(() => undefined);
    if (error instanceof DocumentExtractionError) {
      return errorResponse(error.message, error.statusCode, error.code);
    }
    if (isProviderTimeoutError(error)) {
      console.warn("[ContractClear AI] AI provider exceeded the comparison time budget (AI_PROVIDER_TIMEOUT).");
      return errorResponse("The AI service took too long to compare these documents. Try again shortly or use smaller files.", 504, "AI_PROVIDER_TIMEOUT");
    }

    const message = error instanceof Error ? error.message : "Unknown comparison error";
    if (/AI input limit|characters; the configured AI input limit/i.test(message)) {
      return errorResponse("The documents are too long to compare in one request. Split them into smaller files.", 413, "AI_INPUT_TOO_LARGE");
    }
    console.error("[ContractClear AI] Version comparison failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The contract versions could not be compared right now. Please try again shortly.", 500, "COMPARISON_FAILED");
  }
}
