import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import EmailVerificationToken from "@/models/EmailVerificationToken";
import User from "@/models/User";

export const runtime = "nodejs";

const VerifyBodySchema = z.object({ token: z.string().regex(/^[a-f\d]{64}$/i) });

const VERIFY_PAGE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>Verify email — ContractClear AI</title>
  <style>
    :root{color-scheme:light;--ink:#17231d;--muted:#5e6b63;--green:#256d50;--line:#dce6df;--paper:#f7faf8}
    *{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;min-height:100vh;display:grid;place-items:center;padding:24px}
    main{width:min(100%,520px);background:#fff;border:1px solid var(--line);border-radius:18px;padding:32px;box-shadow:0 16px 45px #183b2810}
    .brand{color:var(--green);font-size:13px;font-weight:800;letter-spacing:.14em}h1{font-size:26px;line-height:1.2;margin:14px 0}p{color:var(--muted)}button,a{display:inline-block;border:0;border-radius:9px;padding:10px 15px;text-decoration:none;font-weight:700;margin:8px 8px 0 0}button{color:#fff;background:var(--green);cursor:pointer;font:inherit;font-weight:700}button:disabled{opacity:.55;cursor:wait}a{color:var(--green);border:1px solid var(--line)}
  </style>
</head>
<body>
  <main>
    <div class="brand">HIZAKI LABS · CONTRACTCLEAR AI</div>
    <h1>Email verification</h1>
    <p id="verification-status" role="status" aria-live="polite">Select the button below to verify your email address.</p>
    <button id="verify-button" type="button">Verify email address</button>
    <a href="/">Return to ContractClear AI</a>
  </main>
  <script>
    (function () {
      const status = document.getElementById("verification-status");
      const button = document.getElementById("verify-button");
      const token = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
      window.history.replaceState(null, "", window.location.pathname);
      if (!/^[a-f0-9]{64}$/i.test(token)) {
        status.textContent = "This verification link is invalid or expired. Request a new account verification email.";
        button.disabled = true;
        return;
      }
      button.addEventListener("click", async function () {
        button.disabled = true;
        status.textContent = "Verifying your email…";
        try {
          const response = await fetch(window.location.pathname, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token })
          });
          const result = await response.json();
          status.textContent = result.message || result.error || "Email verification could not be completed.";
          if (!response.ok) button.disabled = false;
        } catch {
          status.textContent = "Email verification is temporarily unavailable. Please try again.";
          button.disabled = false;
        }
      });
    })();
  </script>
</body>
</html>`;

export async function GET(): Promise<Response> {
  return new Response(VERIFY_PAGE, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return NextResponse.json({ error: "Verification request is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON verification request is required." }, { status: 400 });
  }
  const parsed = VerifyBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "The verification link is invalid or expired." }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const tokenHash = createHash("sha256").update(parsed.data.token, "utf8").digest("hex");
    const token = await EmailVerificationToken.findOneAndDelete({
      tokenHash,
      expiresAt: { $gt: new Date() },
    }).exec();
    if (!token) {
      return NextResponse.json({ error: "The verification link is invalid or expired." }, { status: 400 });
    }

    const user = await User.findByIdAndUpdate(
      token.userId,
      { $set: { emailVerified: new Date() } },
      { returnDocument: "after" },
    ).exec();
    if (!user) {
      return NextResponse.json({ error: "The account for this verification link no longer exists." }, { status: 410 });
    }

    return NextResponse.json(
      { message: "Email verified. You can now sign in with your email and password." },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Email verification is temporarily unavailable." }, { status: 503 });
  }
}
