import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import ContractReport from "@/models/ContractReport";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ reportId: string }> },
): Promise<NextResponse> {
  const { reportId } = await context.params;
  if (!Types.ObjectId.isValid(reportId)) return errorResponse("Report ID is invalid.", 400, "INVALID_REPORT_ID");

  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to view this report.", 401, "AUTHENTICATION_REQUIRED");
    await connectToDatabase();
    const report = await ContractReport.findOne({ _id: new Types.ObjectId(reportId), userId: user._id }).exec();
    if (!report || (report.expireAt && report.expireAt.getTime() <= Date.now())) {
      return errorResponse("Report not found or it has expired.", 404, "REPORT_NOT_FOUND");
    }
    return NextResponse.json({
      report: {
        id: String(report._id),
        fileName: report.fileName,
        pageCount: report.pageCount,
        pageCountEstimated: report.pageCountEstimated ?? false,
        analyzedPageCount: report.analyzedPageCount ?? null,
        fullScan: report.fullScan ?? null,
        fileType: report.fileType ?? null,
        verifiedQuoteCount: report.verifiedQuoteCount ?? 0,
        unverifiedQuoteCount: report.unverifiedQuoteCount ?? 0,
        score: report.score,
        report: report.reportJSON,
        contractType: report.contractType ?? "",
        jurisdiction: report.jurisdiction ?? "",
        expireAt: report.expireAt?.toISOString() ?? null,
        createdAt: report.createdAt?.toISOString() ?? new Date().toISOString(),
      },
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return errorResponse("The report could not be loaded right now.", 503, "REPORT_LOAD_FAILED");
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ reportId: string }> },
): Promise<NextResponse> {
  const { reportId } = await context.params;
  if (!Types.ObjectId.isValid(reportId)) return errorResponse("Report ID is invalid.", 400, "INVALID_REPORT_ID");

  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to delete a report.", 401, "AUTHENTICATION_REQUIRED");
    await connectToDatabase();
    const result = await ContractReport.deleteOne({ _id: new Types.ObjectId(reportId), userId: user._id }).exec();
    if (result.deletedCount === 0) return errorResponse("Report not found or you do not have access.", 404, "REPORT_NOT_FOUND");
    return successResponse({ deleted: true });
  } catch {
    return errorResponse("The report could not be deleted right now.", 503, "REPORT_DELETE_FAILED");
  }
}
