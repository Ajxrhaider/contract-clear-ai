import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import ContractReport from "@/models/ContractReport";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to view your reports.", 401, "AUTHENTICATION_REQUIRED");
    await connectToDatabase();
    const reports = await ContractReport.find({
      userId: user._id,
      $or: [{ expireAt: null }, { expireAt: { $gt: new Date() } }],
    })
      .select("fileName pageCount pageCountEstimated analyzedPageCount fullScan fileType verifiedQuoteCount unverifiedQuoteCount score contractType jurisdiction expireAt createdAt")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean()
      .exec();

    return NextResponse.json(
      {
        reports: reports.map((report) => ({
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
          contractType: report.contractType ?? "",
          jurisdiction: report.jurisdiction ?? "",
          expireAt: report.expireAt?.toISOString() ?? null,
          createdAt: report.createdAt?.toISOString() ?? new Date().toISOString(),
        })),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return errorResponse("Reports are temporarily unavailable.", 503, "REPORTS_UNAVAILABLE");
  }
}
