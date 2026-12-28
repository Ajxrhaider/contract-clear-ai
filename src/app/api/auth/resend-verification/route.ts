import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import {
  createRawVerificationToken,
  EmailDeliveryError,
  sendVerificationEmail,
} from "@/lib/email";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import EmailVerificationToken from "@/models/EmailVerificationToken";
import User from "@/models/User";

export const runtime = "nodejs";

const ResendBodySchema = z.object({
  email: z.string().trim().email().max(254),
});
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const GENERIC_MESSAGE = "If the account needs verification, a new link will be sent shortly.";

function safeErrorLabel(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const candidate = error as Error & { code?: unknown; statusCode?: unknown };
  const fields = [error.name || "Error"];
  if (typeof candidate.statusCode === "number") fields.push(`status=${candidate.statusCode}`);
  if (typeof candidate.code === "number") fields.push(`code=${candidate.code}`);
  else if (typeof candidate.code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate.code)) {
    fields.push(`code=${candidate.code}`);
  }
  return fields.join(" ");
}

export async function POST(request: Request): Promise<NextResponse> {
  const ipLimit = checkRateLimit(
    `resend-verification:ip:${getClientAddress(request.headers)}`,
    5,
    15 * 60 * 1000,
  );
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many verification requests. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } },
    );
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return NextResponse.json({ error: "Verification request is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }
  const parsed = ResendBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase();
  const emailLimitKey = createHash("sha256").update(email).digest("hex");
  const emailLimit = checkRateLimit(`resend-verification:email:${emailLimitKey}`, 1, 2 * 60 * 1000);
  if (!emailLimit.allowed) {
    return NextResponse.json({ message: GENERIC_MESSAGE }, { status: 202, headers: { "Cache-Control": "no-store" } });
  }

  if (!process.env.RESEND_API_KEY?.trim() || !process.env.EMAIL_FROM?.trim()) {
    return NextResponse.json(
      { error: "Email verification is not configured yet. Please contact the site administrator." },
      { status: 503 },
    );
  }

  let pendingTokenHash: string | null = null;
  try {
    await connectToDatabase();
    const user = await User.findOne({ email }).select("name email emailVerified").lean().exec();
    if (!user || user.emailVerified) {
      return NextResponse.json({ message: GENERIC_MESSAGE }, { status: 202, headers: { "Cache-Control": "no-store" } });
    }

    const rawToken = createRawVerificationToken();
    pendingTokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
    await EmailVerificationToken.create({
      tokenHash: pendingTokenHash,
      userId: user._id,
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
    });

    try {
      await sendVerificationEmail({ to: email, name: user.name ?? "there", rawToken });
    } catch (error) {
      await EmailVerificationToken.deleteOne({ tokenHash: pendingTokenHash }).exec().catch(() => undefined);
      pendingTokenHash = null;
      throw error;
    }

    // Once delivery succeeds, preserve the emailed token even if best-effort old-token cleanup fails.
    const sentTokenHash = pendingTokenHash;
    pendingTokenHash = null;
    await EmailVerificationToken.deleteMany({
      userId: user._id,
      tokenHash: { $ne: sentTokenHash },
    }).exec().catch((error: unknown) => {
      console.warn("[ContractClear AI] Older verification token cleanup failed:", safeErrorLabel(error));
    });

    return NextResponse.json({ message: GENERIC_MESSAGE }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (pendingTokenHash) {
      await EmailVerificationToken.deleteOne({ tokenHash: pendingTokenHash }).exec().catch(() => undefined);
    }
    if (error instanceof EmailDeliveryError) {
      console.error("[ContractClear AI] Verification resend delivery failed:", safeErrorLabel(error));
      return NextResponse.json({ error: "The verification email could not be sent. Please try again later." }, { status: error.statusCode });
    }
    console.error("[ContractClear AI] Verification resend backend failed:", safeErrorLabel(error));
    return NextResponse.json({ error: "Verification email is temporarily unavailable." }, { status: 503 });
  }
}
