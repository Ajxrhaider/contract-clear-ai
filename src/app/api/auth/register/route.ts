import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import { createRawVerificationToken, EmailDeliveryError, sendVerificationEmail } from "@/lib/email";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import EmailVerificationToken from "@/models/EmailVerificationToken";
import User, { USER_PLAN_LIMITS } from "@/models/User";

export const runtime = "nodejs";

const RegistrationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  password: z
    .string()
    .min(12)
    .max(72)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const GENERIC_REGISTRATION_MESSAGE =
  "If this email can be registered, a verification link will be sent shortly.";

function safeRegistrationErrorLabel(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const candidate = error as Error & { code?: unknown; statusCode?: unknown };
  const parts = [error.name || "Error"];
  if (typeof candidate.statusCode === "number") parts.push(`status=${candidate.statusCode}`);
  if (typeof candidate.code === "number") parts.push(`code=${candidate.code}`);
  else if (typeof candidate.code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate.code)) parts.push(`code=${candidate.code}`);
  return parts.join(" ");
}

export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = checkRateLimit(
    `register:${getClientAddress(request.headers)}`,
    5,
    15 * 60 * 1000,
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many account creation attempts. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 16_000) {
    return NextResponse.json({ error: "Registration request is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const parsed = RegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid name and email, and a password of at least 12 characters." },
      { status: 400 },
    );
  }

  if (!process.env.RESEND_API_KEY?.trim() || !process.env.EMAIL_FROM?.trim()) {
    return NextResponse.json(
      { error: "Email verification is not configured yet. Please contact the site administrator." },
      { status: 503 },
    );
  }

  let userId: string | null = null;
  let tokenHash: string | null = null;
  try {
    await connectToDatabase();
    const email = parsed.data.email.toLowerCase();
    const existing = await User.findOne({ email }).select("_id").lean().exec();
    if (existing) {
      return NextResponse.json(
        { message: GENERIC_REGISTRATION_MESSAGE },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.create({
      name: parsed.data.name,
      email,
      passwordHash,
      emailVerified: null,
      plan: "free",
      scanQuota: USER_PLAN_LIMITS.free,
      scansUsed: 0,
      contractVaultEnabled: false,
    });
    userId = String(user._id);

    const rawToken = createRawVerificationToken();
    tokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
    await EmailVerificationToken.create({
      tokenHash,
      userId: user._id,
      expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
    });

    await sendVerificationEmail({
      to: email,
      name: parsed.data.name,
      rawToken,
    });

    return NextResponse.json(
      { message: GENERIC_REGISTRATION_MESSAGE },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return NextResponse.json(
        { message: GENERIC_REGISTRATION_MESSAGE },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (userId) {
      await Promise.allSettled([
        User.deleteOne({ _id: userId, emailVerified: null }).exec(),
        tokenHash ? EmailVerificationToken.deleteOne({ tokenHash }).exec() : Promise.resolve(),
      ]);
    }

    if (error instanceof EmailDeliveryError) {
      console.error("[ContractClear AI] Registration email delivery failed:", safeRegistrationErrorLabel(error));
      return NextResponse.json(
        { error: "The verification email could not be sent. Please try again later." },
        { status: error.statusCode },
      );
    }
    console.error("[ContractClear AI] Registration backend failed:", safeRegistrationErrorLabel(error));
    return NextResponse.json({ error: "Account creation is temporarily unavailable." }, { status: 503 });
  }
}
