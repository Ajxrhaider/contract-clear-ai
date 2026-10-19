import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isProOrLifetime } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { answerContractQuestion } from "@/lib/gemini";
import { formatPagesAsDocumentText } from "@/lib/document-extractor";
import { verifyDocumentSessionToken } from "@/lib/document-session";
import { checkRateLimit } from "@/lib/rate-limit";
import { restorePii, scrubPii } from "@/lib/pii-scrubber";
import { connectToDatabase } from "@/lib/mongodb";
import ContractReport from "@/models/ContractReport";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_CHAT_TEXT_CHARS = (() => {
  const configured = Number.parseInt(process.env.AI_MAX_INPUT_CHARS ?? "150000", 10);
  return Number.isFinite(configured) && configured > 0 ? Math.min(configured, 500_000) : 150_000;
})();
const MAX_CHAT_REQUEST_BYTES = Math.min(2_500_000, MAX_CHAT_TEXT_CHARS * 8 + 100_000);

const ChatRequestSchema = z.object({
  reportId: z.string().regex(/^[a-f\d]{24}$/i),
  documentSessionToken: z.string().min(20).max(4096),
  pages: z
    .array(
      z.object({
        page: z.number().int().min(1).max(200),
        text: z.string().max(500_000),
      }),
    )
    .min(1)
    .max(200),
  question: z.string().trim().min(1).max(2_000),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to use grounded contract Q&A.", 401, "AUTHENTICATION_REQUIRED");
    if (!isProOrLifetime(user.plan)) {
      return errorResponse("Grounded contract Q&A is available on Pro and Lifetime plans.", 403, "PRO_PLAN_REQUIRED");
    }

    const rateLimit = checkRateLimit(`chat:user:${String(user._id)}`, 30, 10 * 60 * 1000);
    if (!rateLimit.allowed) {
      return errorResponse("Too many questions. Please wait a few minutes and try again.", 429, "RATE_LIMITED", {
        "Retry-After": String(rateLimit.retryAfterSeconds),
      });
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_CHAT_REQUEST_BYTES) {
      return errorResponse("The document text exceeds the grounded Q&A request limit.", 413, "CHAT_TEXT_TOO_LARGE");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON");
    }
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse("The question or document session is invalid. Reopen the analyzed contract and try again.", 400, "INVALID_CHAT_REQUEST");
    }

    const { reportId, documentSessionToken, pages, question } = parsed.data;
    if (new Set(pages.map((page) => page.page)).size !== pages.length) {
      return errorResponse("The source pages are invalid. Reopen the analyzed contract and try again.", 400, "INVALID_SOURCE_PAGES");
    }

    const documentText = formatPagesAsDocumentText(pages);
    if (!documentText.trim() || documentText.length > MAX_CHAT_TEXT_CHARS) {
      return errorResponse("The source text is missing or over the current Q&A limit. Reopen the analyzed contract or use a smaller file.", 413, "CHAT_TEXT_TOO_LARGE");
    }

    await connectToDatabase();
    const report = await ContractReport.findById(new Types.ObjectId(reportId)).exec();
    if (!report || (report.expireAt && report.expireAt.getTime() <= Date.now())) {
      return errorResponse("This report has expired. Analyze the document again to continue.", 404, "REPORT_NOT_FOUND");
    }
    if (!report.userId || String(report.userId) !== String(user._id)) {
      return errorResponse("You do not have access to this contract report.", 403, "REPORT_ACCESS_DENIED");
    }
    if (pages.some((page) => page.page > report.pageCount)) {
      return errorResponse("The submitted pages do not match this report.", 400, "INVALID_SOURCE_PAGES");
    }

    const tokenIsValid = verifyDocumentSessionToken({
      token: documentSessionToken,
      reportId,
      ownerId: String(user._id),
      documentText,
    });
    if (!tokenIsValid) {
      return errorResponse("The document session expired or its source text changed. Reopen the analyzed contract and try again.", 403, "DOCUMENT_SESSION_INVALID");
    }

    const scrubbed = scrubPii(documentText, "CHAT");
    const groundedAnswer = await answerContractQuestion({
      contractText: scrubbed.text,
      question,
    });
    return successResponse({ answer: restorePii(groundedAnswer, scrubbed.tokenMap) });
  } catch (error) {
    console.error("[ContractClear AI] Grounded Q&A failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The question could not be answered right now. Please try again shortly.", 500, "CHAT_FAILED");
  }
}
