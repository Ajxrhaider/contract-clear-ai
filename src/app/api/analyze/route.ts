import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isPaidFullScanPlan } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { ContractSelectionSchema } from "@/lib/contract-catalog";
import {
  DocumentExtractionError,
  extractContractDocument,
  formatPagesAsDocumentText,
  getMaxUploadBytes,
} from "@/lib/document-extractor";
import { assertDocumentSessionSecretConfigured, createDocumentSessionToken } from "@/lib/document-session";
import { analyzeContract } from "@/lib/gemini";
import { isProviderTimeoutError } from "@/lib/ai-timeout";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import { reservePlanScan, releasePlanScan, type PlanScanReservation } from "@/lib/plan-access";
import { consumeGuestScanPass, consumePaddleGuestScanPass, PaystackEntitlementError, PaystackServiceError, restoreGuestScanPass } from "@/lib/paystack";
import { restorePii, scrubPii } from "@/lib/pii-scrubber";
import { runDeterministicVerification } from "@/lib/deterministic-verifier";
import { readBoundedFormData, RequestBodyLimitError } from "@/lib/bounded-form-data";
import { connectToDatabase } from "@/lib/mongodb";
import ContractReport, { TEMPORARY_REPORT_TTL_MS } from "@/models/ContractReport";

export const runtime = "nodejs";
export const maxDuration = 60;

const PAGE_LIMIT_FREE = 2;
const MAX_ANALYSIS_TEXT_CHARS = (() => {
  const configured = Number.parseInt(process.env.AI_MAX_INPUT_CHARS ?? "150000", 10);
  return Number.isFinite(configured) && configured > 0 ? Math.min(configured, 500_000) : 150_000;
})();
const PaymentReferenceSchema = z.string().trim().min(6).max(100).regex(/^[A-Za-z0-9_-]+$/);

function parseFile(formData: FormData): File {
  const value = formData.get("file");
  if (!(value instanceof File)) {
    throw new DocumentExtractionError("Upload a PDF or DOCX contract file.", 400, "FILE_REQUIRED");
  }
  return value;
}

function safeErrorDiagnostic(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const candidate = error as Error & { status?: unknown; statusCode?: unknown; code?: unknown };
  const parts = [error.name || "Error"];
  const status = typeof candidate.status === "number"
    ? candidate.status
    : typeof candidate.statusCode === "number" ? candidate.statusCode : null;
  if (status !== null && Number.isInteger(status)) parts.push(`status=${status}`);
  if (typeof candidate.code === "number") parts.push(`code=${candidate.code}`);
  else if (typeof candidate.code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate.code)) parts.push(`code=${candidate.code}`);
  return parts.join(" ");
}

function providerUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  const candidate = error as { status?: unknown; statusCode?: unknown };
  const status = typeof candidate?.status === "number"
    ? candidate.status
    : typeof candidate?.statusCode === "number" ? candidate.statusCode : null;
  return /no ai provider key is configured|api key is not configured|provider request failed/i.test(message) || status === 401 || status === 403;
}

function isAiProviderApiError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const candidate = error as Error & { status?: unknown; statusCode?: unknown };
  return error.name === "ApiError" || typeof candidate.status === "number" || typeof candidate.statusCode === "number";
}

export async function POST(request: Request): Promise<NextResponse> {
  let reservation: PlanScanReservation | null = null;
  let consumedPaymentReference: string | null = null;
  let reportSaved = false;

  try {
    try {
      assertDocumentSessionSecretConfigured();
    } catch {
      return errorResponse("Secure document sessions are not configured. Please contact the site administrator.", 503, "DOCUMENT_SESSION_NOT_CONFIGURED");
    }

    const user = await getCurrentUser();
    const address = getClientAddress(request.headers);
    const rateKey = user ? `analyze:user:${String(user._id)}` : `analyze:ip:${address}`;
    const rateLimit = checkRateLimit(rateKey, user ? 30 : 12, 10 * 60 * 1000);
    if (!rateLimit.allowed) {
      return errorResponse("Too many scan requests. Please wait a few minutes and try again.", 429, "RATE_LIMITED", {
        "Retry-After": String(rateLimit.retryAfterSeconds),
      });
    }

    let formData: FormData;
    try {
      formData = await readBoundedFormData(request, getMaxUploadBytes() + 128_000);
    } catch (error) {
      if (error instanceof RequestBodyLimitError) {
        return errorResponse("The upload is too large. Upload a smaller PDF or DOCX file.", 413, "REQUEST_TOO_LARGE");
      }
      return errorResponse("The upload form could not be read. Check the file and try again.", 400, "INVALID_MULTIPART");
    }

    const selection = ContractSelectionSchema.safeParse({
      contractType: formData.get("contractType"),
      jurisdiction: formData.get("jurisdiction"),
    });
    if (!selection.success) {
      return errorResponse("Select a contract type and governing jurisdiction.", 400, "INVALID_SELECTION");
    }

    const file = parseFile(formData);
    let fullScan = false;
    const rawReference = formData.get("paymentReference");
    const reference = typeof rawReference === "string" && rawReference.trim() ? rawReference.trim() : null;

    if (reference) {
      const parsedReference = PaymentReferenceSchema.safeParse(reference);
      if (!parsedReference.success) {
        return errorResponse("The payment reference is invalid.", 400, "INVALID_PAYMENT_REFERENCE");
      }
      const rawEmail = formData.get("email");
      const paymentEmail = typeof rawEmail === "string" ? rawEmail : null;
      const rawProvider = formData.get("paymentProvider");
      const paymentProvider = rawProvider === "paddle" ? "paddle" : "paystack";
      const payment = paymentProvider === "paddle"
        ? await consumePaddleGuestScanPass({
            reference: parsedReference.data,
            email: paymentEmail,
            userId: user ? String(user._id) : null,
          })
        : await consumeGuestScanPass({
            reference: parsedReference.data,
            email: paymentEmail,
            userId: user ? String(user._id) : null,
          });
      consumedPaymentReference = payment.reference;
      fullScan = true;
    } else if (user) {
      reservation = await reservePlanScan(user);
      if (reservation) {
        fullScan = true;
      } else if (isPaidFullScanPlan(user.plan) || user.teamId) {
        return errorResponse(
          "Your full-document scan allowance has been used for this period. Renew, purchase a scan-credit pack, or use an individual one-off scan to continue.",
          402,
          "SCAN_QUOTA_EXCEEDED",
        );
      }
    }

    const extracted = await extractContractDocument(file, fullScan ? {} : { maxPages: PAGE_LIMIT_FREE });
    const analyzedPages = extracted.pages;
    const documentText = formatPagesAsDocumentText(analyzedPages);
    if (documentText.length > MAX_ANALYSIS_TEXT_CHARS) {
      throw new DocumentExtractionError(
        `The extracted text is over the current ${MAX_ANALYSIS_TEXT_CHARS.toLocaleString()}-character AI input limit. Split the document and try again.`,
        413,
        "AI_INPUT_TOO_LARGE",
      );
    }

    const scrubbed = scrubPii(documentText, "ANALYSIS");
    const modelReport = await analyzeContract({
      contractText: scrubbed.text,
      contractType: selection.data.contractType,
      jurisdiction: selection.data.jurisdiction,
      pageCount: analyzedPages.length,
    });
    const restoredReport = restorePii(modelReport, scrubbed.tokenMap);
    const verification = runDeterministicVerification(restoredReport, documentText);

    await connectToDatabase();
    // Re-read an authenticated user's consent at persistence time. Vault is used only when it was
    // enabled before this scan began and remains enabled when the structured report is saved.
    const currentUser = user ? await getCurrentUser() : null;
    const vaultEligible = Boolean(
      process.env.CONTRACT_VAULT_ENABLED === "true" &&
        user &&
        currentUser &&
        String(currentUser._id) === String(user._id) &&
        user.contractVaultEnabled &&
        currentUser.contractVaultEnabled &&
        (currentUser.plan === "pro" || currentUser.plan === "lifetime"),
    );
    const expireAt = vaultEligible
      ? null
      : new Date(Date.now() + TEMPORARY_REPORT_TTL_MS);

    const savedReport = await ContractReport.create({
      userId: user?._id ?? null,
      fileName: extracted.fileName,
      pageCount: extracted.pageCount,
      pageCountEstimated: extracted.pageCountEstimated,
      analyzedPageCount: analyzedPages.length,
      fullScan,
      fileType: extracted.fileType,
      verifiedQuoteCount: verification.verifiedQuoteCount,
      unverifiedQuoteCount: verification.unverifiedQuoteCount,
      score: verification.report.riskScore,
      reportJSON: verification.report,
      contractType: selection.data.contractType,
      jurisdiction: selection.data.jurisdiction,
      expireAt,
    });
    reportSaved = true;

    const ownerId = user ? String(user._id) : "guest";
    const reportId = String(savedReport._id);
    const documentSessionToken = createDocumentSessionToken({
      reportId,
      ownerId,
      documentText,
      ttlMilliseconds: TEMPORARY_REPORT_TTL_MS,
    });

    return successResponse({
      reportId,
      report: verification.report,
      fileName: extracted.fileName,
      fileType: extracted.fileType,
      pageCount: extracted.pageCount,
      pageCountEstimated: extracted.pageCountEstimated,
      analyzedPageCount: analyzedPages.length,
      lockedPageCount: Math.max(0, extracted.pageCount - analyzedPages.length),
      fullScan,
      pages: analyzedPages,
      documentSessionToken,
      verification: {
        verifiedQuoteCount: verification.verifiedQuoteCount,
        unverifiedQuoteCount: verification.unverifiedQuoteCount,
        findings: verification.findings,
      },
      reportExpiresAt: expireAt?.toISOString() ?? null,
      vaultStored: vaultEligible,
    });
  } catch (error) {
    if (!reportSaved) {
      await Promise.allSettled([
        releasePlanScan(reservation),
        consumedPaymentReference ? restoreGuestScanPass(consumedPaymentReference) : Promise.resolve(),
      ]);
    }

    if (error instanceof DocumentExtractionError) {
      return errorResponse(error.message, error.statusCode, error.code);
    }
    if (error instanceof PaystackEntitlementError) {
      return errorResponse(error.message, error.statusCode, "PAYMENT_NOT_ENTITLED");
    }
    if (error instanceof PaystackServiceError) {
      return errorResponse(error.message, error.statusCode, "PAYMENT_SERVICE_UNAVAILABLE");
    }
    if (isProviderTimeoutError(error)) {
      console.warn("[ContractClear AI] AI provider exceeded the analysis time budget:", safeErrorDiagnostic(error));
      return errorResponse("The AI service took too long to respond. Try again shortly or use a smaller document.", 504, "AI_PROVIDER_TIMEOUT");
    }
    if (providerUnavailable(error)) {
      console.error("[ContractClear AI] AI provider configuration/authorization failed:", safeErrorDiagnostic(error));
      return errorResponse("Contract analysis is not configured correctly. The site administrator should check the AI provider key and model access.", 503, "AI_NOT_CONFIGURED");
    }

    const message = error instanceof Error ? error.message : "Unknown analysis error";
    if (/AI input limit|characters; the configured AI input limit/i.test(message)) {
      return errorResponse("The document is too long for one scan. Split it into smaller files and try again.", 413, "AI_INPUT_TOO_LARGE");
    }

    console.error("[ContractClear AI] Contract analysis failed:", safeErrorDiagnostic(error));
    if (isAiProviderApiError(error)) {
      return errorResponse("The configured AI provider rejected or could not complete this request. Check the provider model, access, and quota, then try again.", 502, "AI_PROVIDER_FAILED");
    }
    return errorResponse("The contract could not be analyzed right now. Please try again shortly.", 500, "ANALYSIS_FAILED");
  }
}
