# ContractClear AI — Phase 2 complete source

> This document contains the **entire ready-to-paste contents** of every file added or changed in Phase 2. Unchanged Phase 1 source and the complete project tree are included in `contract-clear-ai-phase2.zip`. No npm dependency was added in Phase 2; the clean Phase 1 manifest/lockfile are retained.

## Phase 2 implementation

- Auth.js v5 JWT auth with Google and email/password Credentials; Credentials registration requires one-time email verification via Resend REST API (no Nodemailer).
- MongoDB plan state, atomic monthly scan reservations, 24-hour report TTL, one-off Paystack scan passes, and idempotent webhook processing.
- Secure PDF/DOCX extraction, Nigerian PII scrubbing before AI calls, source/page-aware quote verification, signed temporary Q&A sessions, Pro comparison, and grounded Pro Q&A.
- Server limits: 4 MiB uploads, 200 pages; free scans process only the first two pages. DOCX pagination is labeled as an estimate. Raw files/source text are not stored.

## Complete added/modified files

### `.env.example`

````dotenv
# App URLs (use your HTTPS production origin in deployment)
NEXT_PUBLIC_APP_URL=http://localhost:3000
AUTH_URL=http://localhost:3000
AUTH_SECRET=
# Optional separate HMAC key (at least 32 characters); if blank, AUTH_SECRET is used.
ANALYSIS_SESSION_SECRET=

# MongoDB Atlas or another MongoDB deployment
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority
# Keep true to create the declared TTL indexes automatically. Set false only after a migration.
MONGOOSE_AUTO_INDEX=true

# Auth.js v5 Google OAuth (Credentials/email + password works without Google)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
# Credentials sign-up requires email verification via Resend's API (no Nodemailer dependency).
RESEND_API_KEY=
EMAIL_FROM=Hizaki Labs <no-reply@example.com>

# AI provider: gemini (default) or deepseek
AI_PROVIDER=gemini
AI_MODEL=gemini-2.5-flash
GEMINI_API_KEY=
# Optional same-provider fallback, for example gemini-2.5-pro.
GEMINI_FALLBACK_MODEL=
# Optional cross-provider fallback. Set both values for a DeepSeek fallback.
AI_FALLBACK_PROVIDER=
AI_FALLBACK_MODEL=
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com
AI_MAX_RETRIES=3
AI_RETRY_BASE_MS=750
AI_MAX_OUTPUT_TOKENS=8192
AI_MAX_INPUT_CHARS=150000

# Paystack secret key is server-only. Never expose it in NEXT_PUBLIC_* variables.
PAYSTACK_SECRET_KEY=
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY=
PAYSTACK_CALLBACK_URL=
# Plan codes are created in Paystack Dashboard. The API checks monthly interval, NGN currency,
# and the configured kobo amount before it starts a Basic or Pro subscription.
PAYSTACK_PLAN_BASIC_CODE=
PAYSTACK_PLAN_PRO_CODE=
# Amounts are in kobo: ₦1,500 one-off, ₦2,000 Basic/month, ₦4,000 Pro/month, ₦10,000 Lifetime.
PAYSTACK_GUEST_SCAN_AMOUNT_KOBO=150000
PAYSTACK_BASIC_AMOUNT_KOBO=200000
PAYSTACK_PRO_AMOUNT_KOBO=400000
PAYSTACK_LIFETIME_AMOUNT_KOBO=1000000

# Upload and privacy controls
MAX_UPLOAD_BYTES=4194304
# Persistent structured-report history requires both this server flag and a user's Pro/Lifetime
# contractVaultEnabled consent. Raw PDF/DOCX binaries are never persisted by these APIs.
CONTRACT_VAULT_ENABLED=false
````

### `README.md`

````md
# ContractClear AI

**ContractClear AI** is a contract-understanding and audit assistant by Hizaki Labs for Nigerian freelancers, remote contractors, SME owners, and tenants, with focused issue-spotting for the FCT. It explains contract language, surfaces points to discuss, and helps users keep track of obligations. It is not a lawyer replacement.

> **Disclaimer:** ContractClear AI provides automated contract analysis for informational purposes only and does not constitute formal legal advice. Always consult a qualified legal practitioner before executing binding agreements.

## Product and legal guardrails

- Findings are informational issue-spotting, not legal opinions, enforceability decisions, signing approval, or guarantees.
- Uploaded contracts are treated as untrusted data. The model is instructed to ignore embedded prompt-like instructions and not to invent clauses, citations, parties, dates, or quotations.
- AI quotations are deterministically checked against extracted source text, including the cited page when page markers are available. Unverified quotations remain marked and are not presented as verified.
- Nigerian identity/contact data is scrubbed before text is sent to an external model. Placeholder mappings remain in the current server request and are never written to MongoDB or sent to the model.
- Raw PDF/DOCX binaries and full extracted source text are not persisted. MongoDB stores structured `reportJSON` only. Guest/free and non-vault reports expire after 24 hours; MongoDB's TTL monitor deletes them asynchronously, not at an exact second.
- Persistent structured report history requires **both** the `CONTRACT_VAULT_ENABLED=true` server flag and an affirmative `contractVaultEnabled` user preference on a Pro/Lifetime account. Even then, these APIs do not store the original files or source text.
- FCT tenancy checks are screening cues only. Whether any notice period or remedy applies depends on the facts and current law and should be checked by a qualified FCT practitioner.
- Use **“Standard terms”** for ordinary clauses and **“Issues to discuss before signing”** for material questions. Do not label a contract safe or approved for execution.

## Phase 2 architecture

```text
src/
  auth.ts                                  Auth.js v5 Google + verified email/password Credentials
  types/next-auth.d.ts                     Session/JWT plan-state types
  app/api/
    auth/[...nextauth]/route.ts            Auth.js App Router handlers
    auth/register/route.ts                 Rate-limited registration + email verification
    auth/verify-email/route.ts             One-time verification-token consumer
    analyze/route.ts                       PDF/DOCX extraction, PII scrubbing, analysis, quota, report save
    compare/route.ts                       Pro/Lifetime version comparison
    chat/route.ts                          Pro/Lifetime contract-grounded Q&A
    paystack/initialize/route.ts            Server-controlled checkout initialization
    paystack/webhook/route.ts               HMAC-verified, idempotent Paystack events
  lib/
    api-auth.ts, api-response.ts            Current MongoDB user and consistent JSON responses
    contract-catalog.ts                     Contract type and jurisdiction allowlists
    document-extractor.ts                   pdf-parse v2 + Mammoth; 2-page free tier
    document-session.ts                     Signed source-text hash for temporary grounded Q&A
    email.ts                                Resend REST API verification email (no Nodemailer)
    plan-access.ts, rate-limit.ts            Atomic scan-quota reservation + process-local burst limits
    paystack.ts                              Plan validation, transaction verify, one-off scan pass
    pii-scrubber.ts                          Namespaced local PII masking/restoration
    deterministic-verifier.ts                Source/page-aware quote and metadata verification
    gemini.ts                                Strict schemas, Gemini/DeepSeek orchestration and fallbacks
  models/
    User.ts                                  Auth identity, plan/quota, consent and Paystack state
    ContractReport.ts                        Structured report and 24-hour TTL
    PaymentIntent.ts                         One-off scan reference; no uploaded document data
    PaystackEvent.ts                         Webhook idempotency/lease state
    EmailVerificationToken.ts                Hashed, one-time email token with TTL
```

The project uses the Next.js App Router, TypeScript, Tailwind CSS, Auth.js v5, Mongoose/MongoDB, `pdf-parse` v2, Mammoth, Zod, the Google GenAI SDK, and Paystack's REST API. `next-auth@beta` is intentional because Auth.js v5 is distributed through the beta tag. No Nodemailer package is installed; verification email uses Resend's HTTPS API.

## Plans and server-enforced access

The API enforces entitlements server-side; client UI must not be the source of truth.

| Tier | Default price | Server entitlement |
|---|---:|---|
| Free | ₦0 | Analyze only the first **two** pages of each uploaded document. |
| One-off scan | ₦1,500 once | One full-document scan, verified with Paystack and atomically marked used. |
| Basic | ₦2,000/month | Five full-document scans per billing period. |
| Pro | ₦4,000/month | Fifty full-document scans per billing period, version comparison, grounded Q&A, and eligible Vault history. |
| Lifetime | ₦10,000 once | Ten full-document scans per rolling 30-day quota period and Pro feature access; no recurring payment. |

The Basic/Pro monthly amounts are read from the server environment and checked against the corresponding Paystack monthly NGN plan before checkout. Lifetime and the one-off scan are non-recurring transactions. Comparison consumes one full-scan quota unit; chat questions do not consume scan units but are rate-limited. Quotas are reserved atomically before model use and released if extraction, analysis, or report persistence fails.

## Authentication and email verification

- Auth.js uses JWT sessions and synchronizes Google/verified-Credentials sign-ins with MongoDB `User` state.
- Google is enabled when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are configured. Add `https://YOUR_DOMAIN/api/auth/callback/google` to the Google OAuth authorized redirect URIs.
- Credentials sign-in is email/password. Registration at `POST /api/auth/register` requires a 12-character minimum password and a Resend email verification link; unverified accounts cannot sign in. The verification token is stored hashed, is one-use, and expires after 24 hours.
- Add `RESEND_API_KEY` and a verified sender in `EMAIL_FROM` to enable Credentials registration. The application does not install or use Nodemailer.
- Registration and authentication have process-local burst limits. They help limit bursts in one Node isolate, but they are not a globally shared production rate limiter; use an edge/WAF or shared store before high-volume public launch.

## API contracts

All routes validate their inputs, return no-store JSON, and avoid logging document text or PII mappings.

### `POST /api/analyze`

`multipart/form-data` fields:

- `file`: PDF or DOCX (maximum 4 MiB; maximum 200 physical/estimated pages).
- `contractType`: one value from `src/lib/contract-catalog.ts`.
- `jurisdiction`: one value from `src/lib/contract-catalog.ts`.
- Optional `paymentReference` and `email`: a one-off Paystack scan reference and its checkout email.

Returns a structured report, page counts, extracted pages for local viewing, deterministic verification findings, and a short-lived signed `documentSessionToken`. Free accounts receive only the first two extracted pages; later pages are neither analyzed nor returned. PDF page counts are physical. DOCX pagination is layout-dependent, so the API labels its word-count page estimate rather than claiming exact Word pagination. Image-only/scanned PDFs without selectable text return a clear 422 response; OCR is not included in Phase 2.

### `POST /api/compare`

`multipart/form-data`: `fileV1`, `fileV2`, `contractType`, and `jurisdiction`. Pro/Lifetime only; one quota unit. Both files are fully extracted, PII-scrubbed with distinct token namespaces, compared, and returned without persistence.

### `POST /api/chat`

JSON body: `{ "reportId", "documentSessionToken", "pages", "question" }`. Pro/Lifetime only. The pages must be the exact analyzed pages returned by `/api/analyze`; a signed SHA-256-bound session token rejects altered source text and expires after 24 hours. Citations are checked against the cited source page. Chat history and original contract text are not stored. After a reload, upload the document again to start a new grounded session.

### `POST /api/paystack/initialize`

JSON body: `{ "tier": "guest_scan" | "basic" | "pro" | "lifetime", "email?" }`. Monthly/Lifetime checkout requires sign-in; one-off scan checkout can be initiated with an email. The server chooses the amount/plan code; it never trusts a client-supplied amount.

### `POST /api/paystack/webhook`

Configure this endpoint in the Paystack dashboard. It verifies `x-paystack-signature` against the exact raw body using HMAC-SHA512 before processing. Event keys are unique, processing is leased for safe retries, and payment plan activation uses Paystack references to avoid duplicate quota resets.

### Authentication routes

- `GET/POST /api/auth/[...nextauth]`: Auth.js providers/session endpoints.
- `POST /api/auth/register`: `{ "name", "email", "password" }`.
- `GET /api/auth/verify-email#token=...`: serve the verification page; its script posts the one-time fragment token to `POST /api/auth/verify-email`, so the token is not sent in the page-request URL.

## Requirements and project setup

- Node.js **20.19 or newer** (Node 22 LTS is recommended).
- npm 10 or newer.
- MongoDB, a Google AI Studio API key (or configured DeepSeek key), Google OAuth credentials (optional if using verified Credentials), Resend email credentials (for registration), and Paystack credentials (for checkout).

Run these commands from the requested Linux terminal location. To recreate the scaffold, skip the starter install and then use the supplied lockfile/dependencies:

```bash
cd ~/Documents/WWW
npx create-next-app@latest contract-clear-ai \
  --ts \
  --tailwind \
  --eslint \
  --app \
  --src-dir \
  --import-alias "@/*" \
  --use-npm \
  --yes \
  --skip-install
cd ~/Documents/WWW/contract-clear-ai
mkdir -p src/lib src/models src/components src/app public/images
# Replace the scaffold files with the files in this Phase 2 source bundle.
# Keep the supplied package-lock.json and install its exact resolved tree:
npm ci
```

If setting up manually, copy the complete source files from the companion Phase 2 code document into their matching paths, or extract the delivered Phase 2 ZIP into the project directory. Do not commit `.env.local` or any provider secrets.

## Icon and favicon placement

The custom favicon/icon binaries were not provided, so no placeholder binary is included. Copy your own source images to these exact destinations when available.

**App Router metadata convention paths:**

- `~/Documents/WWW/contract-clear-ai/src/app/favicon.ico`
- `~/Documents/WWW/contract-clear-ai/src/app/icon.svg`
- `~/Documents/WWW/contract-clear-ai/src/app/icon.ico`

**Public static paths for manifest, navbar images, and other `<img>` elements:**

- `~/Documents/WWW/contract-clear-ai/public/favicon.ico`
- `~/Documents/WWW/contract-clear-ai/public/favicon.svg`
- `~/Documents/WWW/contract-clear-ai/public/images/icon.svg`
- `~/Documents/WWW/contract-clear-ai/public/images/icon.ico`

If the four source files are in `~/Downloads` as `favicon.ico`, `favicon.svg`, `icon.ico`, and `icon.svg`, run:

```bash
cd ~/Documents/WWW/contract-clear-ai
mkdir -p src/app public/images
cp ~/Downloads/favicon.ico src/app/favicon.ico
cp ~/Downloads/icon.svg src/app/icon.svg
cp ~/Downloads/icon.ico src/app/icon.ico
cp ~/Downloads/favicon.ico public/favicon.ico
cp ~/Downloads/favicon.svg public/favicon.svg
cp ~/Downloads/icon.svg public/images/icon.svg
cp ~/Downloads/icon.ico public/images/icon.ico
```

For in-page use, reference static assets as `/images/icon.svg` or `/images/icon.ico`, not route-relative paths. The App Router metadata and `public/site.webmanifest` use these explicit destinations.

## Environment variables

1. Copy `.env.example` to `.env.local`.
2. Set `MONGODB_URI` to a private MongoDB connection string. Keep `MONGOOSE_AUTO_INDEX=true` until declared indexes (including report, payment-intent, and verification-token TTL indexes) are provisioned; set it to `false` only after a production migration creates them.
3. Set `AUTH_SECRET` to a long random secret (`openssl rand -base64 32`). Optionally set a separate `ANALYSIS_SESSION_SECRET` of at least 32 characters; otherwise the signed document-session token uses `AUTH_SECRET`.
4. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for Google sign-in. Add `RESEND_API_KEY` and a sender/domain verified with Resend for email/password registration and verification. `EMAIL_FROM` should be a valid sender such as `Hizaki Labs <no-reply@your-domain>`.
5. Set `GEMINI_API_KEY` for the default Gemini provider. Keep all provider keys server-side. For DeepSeek primary analysis, set `AI_PROVIDER=deepseek`, `AI_MODEL=deepseek-chat`, and `DEEPSEEK_API_KEY`. Optional Gemini fallback: `GEMINI_FALLBACK_MODEL=gemini-2.5-pro`; cross-provider fallback: set `AI_FALLBACK_PROVIDER` and `AI_FALLBACK_MODEL` together.
6. Set `PAYSTACK_SECRET_KEY`, `PAYSTACK_PLAN_BASIC_CODE`, and `PAYSTACK_PLAN_PRO_CODE`. Create the Basic and Pro plans in Paystack as monthly NGN plans at the matching server-configured amounts. The code fetches each plan before checkout and rejects a mismatched amount, currency, or interval. Set `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` only if a later browser component uses Paystack Inline; the server redirect flow does not expose the secret key.
7. Set `NEXT_PUBLIC_APP_URL`, `AUTH_URL`, and optionally `PAYSTACK_CALLBACK_URL` to the correct origin. Use HTTPS in production. Add `/api/paystack/webhook` to the Paystack dashboard webhook setting.
8. Leave `CONTRACT_VAULT_ENABLED=false` until the Vault consent/settings UI and privacy notice are ready. Persistent structured reports require both this server switch and the user's Pro/Lifetime `contractVaultEnabled` preference. Raw files are not stored.
9. `MAX_UPLOAD_BYTES` is capped at 4 MiB to stay below common serverless request-body limits. Split larger files. `AI_MAX_INPUT_CHARS` defaults to 150,000 characters.
10. Never commit `.env.local`, MongoDB credentials, Resend/AI keys, OAuth secrets, or Paystack secret keys.

An AI request queue and burst rate limits are process-local, not distributed. The model helper retries retryable provider failures with exponential backoff and optional configured fallbacks. Review Vercel function duration/memory limits and your selected deployment plan; keep the serverless timeout long enough for your configured AI retries and fallback behavior.

## Privacy, retention, and Nigerian law

- `scrubPii()` masks common Nigerian BVN/NIN-like values, 10-digit account numbers, Nigerian mobile numbers, and email addresses before external AI calls. This is data minimization, not a guarantee that every identifier in every file will be detected.
- Keep the PII token map only in the active request context. Do not persist or log it. PII is restored server-side only for the response to the same user request.
- PDFs use `pdf-parse` 2.x (`PDFParse`, `getInfo()`, partial-page `getText()`, `destroy()`). DOCX extraction uses Mammoth. DOCX page breaks depend on rendering/layout; estimated pagination is clearly identified in API responses and must not be represented as exact.
- MongoDB stores only structured `reportJSON` by default. Temporary report records expire after 24 hours via TTL (asynchronous). A Vault-enabled Pro/Lifetime account may retain structured reports only; it does not turn on binary or source-text storage.
- These engineering measures do not by themselves establish NDPA/NDPC compliance. Before production, obtain privacy/legal review, publish a clear privacy/retention notice, define deletion and data-subject request procedures, secure MongoDB access, and review model/email/payment vendor data-processing terms.
- The FCT tenancy checklist is a product screening cue, not a legal conclusion. Confirm current laws, dates, scope, and facts with a qualified practitioner.

## Local development and validation

```bash
cd ~/Documents/WWW/contract-clear-ai
cp .env.example .env.local
# Set local MongoDB, AI, Auth.js, Google/Resend, and Paystack values as needed.
npm run dev
```

Checks used for this Phase 2 implementation:

```bash
npm run typecheck
npm run lint
npm run build
npm audit
```

Real Google OAuth, email delivery, MongoDB TTL, AI provider, and Paystack transaction/webhook behavior require valid sandbox credentials and a reachable database; do not switch Paystack to live mode until test transactions and webhook retries have been exercised.

## Deployment

1. Create a production MongoDB database and set secure network access. Provision the declared indexes.
2. Add each required server-side variable from `.env.example` to Vercel Project Settings → Environment Variables. Never add `PAYSTACK_SECRET_KEY`, `AUTH_SECRET`, AI keys, or `RESEND_API_KEY` with a `NEXT_PUBLIC_` prefix.
3. Add the production origin to Google OAuth and Paystack callback settings. Configure the Paystack webhook endpoint at `https://YOUR_DOMAIN/api/paystack/webhook`.
4. Deploy after the Phase 3 UI and consent controls are in place. Review Vercel body-size, memory, and function-duration limits against the 4 MiB upload size and AI timeout/retry policy.
5. Verify production logs do not contain contract text, PII mappings, authentication tokens, payment secrets, or raw webhook bodies.

## License

MIT. See [`LICENSE`](./LICENSE).
````

### `src/auth.ts`

````ts
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import User, { USER_PLAN_LIMITS, type UserPlan } from "@/models/User";

const CredentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});

const providers: Provider[] = [
  Credentials({
    name: "Email and password",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(rawCredentials, request) {
      const parsed = CredentialsSchema.safeParse(rawCredentials);
      if (!parsed.success) return null;

      const ip = getClientAddress(request.headers);
      if (!checkRateLimit(`credentials:${ip}`, 12, 15 * 60 * 1000).allowed) return null;

      await connectToDatabase();
      const user = await User.findOne({ email: parsed.data.email.toLowerCase() })
        .select("+passwordHash")
        .exec();
      if (!user?.passwordHash || !user.emailVerified) return null;

      const passwordMatches = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!passwordMatches) return null;

      return {
        id: String(user._id),
        name: user.name ?? null,
        email: user.email ?? null,
        image: user.image ?? null,
      };
    },
  }),
];

// Google OAuth is enabled whenever its server-side credentials are configured.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.unshift(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  );
}

function copyUserState(
  token: Record<string, unknown>,
  user: {
    _id: unknown;
    plan: UserPlan;
    scanQuota: number;
    scansUsed: number;
    contractVaultEnabled: boolean;
  },
): void {
  token.sub = String(user._id);
  token.plan = user.plan;
  token.scanQuota = user.scanQuota;
  token.scansUsed = user.scansUsed;
  token.contractVaultEnabled = user.contractVaultEnabled;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  providers,
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google") return true;
      if (!user.email || !user.emailVerified) return false;

      await connectToDatabase();
      const email = user.email.trim().toLowerCase();
      await User.findOneAndUpdate(
        { email },
        {
          $set: {
            email,
            name: user.name ?? null,
            image: user.image ?? null,
            emailVerified: user.emailVerified,
          },
          $setOnInsert: {
            plan: "free",
            scanQuota: USER_PLAN_LIMITS.free,
            scansUsed: 0,
            contractVaultEnabled: false,
          },
        },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
      ).exec();
      return true;
    },
    async jwt({ token, user }) {
      await connectToDatabase();
      let databaseUser = null;

      if (user?.email) {
        databaseUser = await User.findOne({ email: user.email.toLowerCase() }).exec();
      }
      if (!databaseUser && token.sub && /^[a-f\d]{24}$/i.test(token.sub)) {
        databaseUser = await User.findById(token.sub).exec();
      }

      if (databaseUser) copyUserState(token, databaseUser);
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.plan = (token.plan as UserPlan | undefined) ?? "free";
        session.user.scanQuota = typeof token.scanQuota === "number" ? token.scanQuota : -1;
        session.user.scansUsed = typeof token.scansUsed === "number" ? token.scansUsed : 0;
        session.user.contractVaultEnabled = token.contractVaultEnabled === true;
      }
      return session;
    },
  },
});
````

### `src/types/next-auth.d.ts`

````ts
import type { DefaultSession } from "next-auth";
import type { UserPlan } from "@/models/User";

declare module "next-auth" {
  interface User {
    emailVerified?: Date | null;
  }

  interface Session {
    user: {
      id: string;
      plan: UserPlan;
      scanQuota: number;
      scansUsed: number;
      contractVaultEnabled: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    plan?: UserPlan;
    scanQuota?: number;
    scansUsed?: number;
    contractVaultEnabled?: boolean;
  }
}
````

### `src/app/api/auth/[...nextauth]/route.ts`

````ts
import { handlers } from "@/auth";

export const runtime = "nodejs";
export const { GET, POST } = handlers;
````

### `src/app/api/auth/register/route.ts`

````ts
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
      return NextResponse.json(
        { error: "The verification email could not be sent. Please try again later." },
        { status: error.statusCode },
      );
    }
    return NextResponse.json({ error: "Account creation is temporarily unavailable." }, { status: 503 });
  }
}
````

### `src/app/api/auth/verify-email/route.ts`

````ts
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
      { new: true },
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
````

### `src/app/api/analyze/route.ts`

````ts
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
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import { reservePlanScan, releasePlanScan, type PlanScanReservation } from "@/lib/plan-access";
import { consumeGuestScanPass, PaystackEntitlementError, PaystackServiceError, restoreGuestScanPass } from "@/lib/paystack";
import { restorePii, scrubPii } from "@/lib/pii-scrubber";
import { runDeterministicVerification } from "@/lib/deterministic-verifier";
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

function providerUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return /no ai provider key is configured|api key is not configured|provider request failed/i.test(message);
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

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > getMaxUploadBytes() + 128_000) {
      return errorResponse("The upload is too large. Upload a smaller PDF or DOCX file.", 413, "REQUEST_TOO_LARGE");
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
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
        return errorResponse("The Paystack payment reference is invalid.", 400, "INVALID_PAYMENT_REFERENCE");
      }
      const rawEmail = formData.get("email");
      const paymentEmail = typeof rawEmail === "string" ? rawEmail : null;
      const payment = await consumeGuestScanPass({
        reference: parsedReference.data,
        email: paymentEmail,
        userId: user ? String(user._id) : null,
      });
      consumedPaymentReference = payment.reference;
      fullScan = true;
    } else if (user && isPaidFullScanPlan(user.plan)) {
      reservation = await reservePlanScan(user);
      if (!reservation) {
        return errorResponse(
          "Your full-document scan quota has been used for this billing period. Upgrade, renew, or purchase a one-off scan to continue.",
          402,
          "SCAN_QUOTA_EXCEEDED",
        );
      }
      fullScan = true;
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
    const vaultEligible = Boolean(
      process.env.CONTRACT_VAULT_ENABLED === "true" &&
        user &&
        user.contractVaultEnabled &&
        (user.plan === "pro" || user.plan === "lifetime"),
    );
    const expireAt = vaultEligible
      ? null
      : new Date(Date.now() + TEMPORARY_REPORT_TTL_MS);

    const savedReport = await ContractReport.create({
      userId: user?._id ?? null,
      fileName: extracted.fileName,
      pageCount: extracted.pageCount,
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
    if (providerUnavailable(error)) {
      return errorResponse("Contract analysis is not configured yet. Please contact the site administrator.", 503, "AI_NOT_CONFIGURED");
    }

    const message = error instanceof Error ? error.message : "Unknown analysis error";
    if (/AI input limit|characters; the configured AI input limit/i.test(message)) {
      return errorResponse("The document is too long for one scan. Split it into smaller files and try again.", 413, "AI_INPUT_TOO_LARGE");
    }

    console.error("[ContractClear AI] Contract analysis failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The contract could not be analyzed right now. Please try again shortly.", 500, "ANALYSIS_FAILED");
  }
}
````

### `src/app/api/compare/route.ts`

````ts
import { NextResponse } from "next/server";
import { getCurrentUser, isProOrLifetime } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { ContractSelectionSchema } from "@/lib/contract-catalog";
import {
  DocumentExtractionError,
  extractContractDocument,
  formatPagesAsDocumentText,
  getMaxUploadBytes,
} from "@/lib/document-extractor";
import { compareContractVersions } from "@/lib/gemini";
import { checkRateLimit } from "@/lib/rate-limit";
import { reservePlanScan, releasePlanScan, type PlanScanReservation } from "@/lib/plan-access";
import { restorePii, scrubPii } from "@/lib/pii-scrubber";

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
    if (!user) return errorResponse("Sign in with a Pro or Lifetime account to compare contract versions.", 401, "AUTHENTICATION_REQUIRED");
    if (!isProOrLifetime(user.plan)) {
      return errorResponse("Version comparison is available on Pro and Lifetime plans.", 403, "PRO_PLAN_REQUIRED");
    }

    const rateLimit = checkRateLimit(`compare:user:${String(user._id)}`, 15, 10 * 60 * 1000);
    if (!rateLimit.allowed) {
      return errorResponse("Too many comparison requests. Please wait and try again.", 429, "RATE_LIMITED", {
        "Retry-After": String(rateLimit.retryAfterSeconds),
      });
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (
      Number.isFinite(contentLength) &&
      contentLength > 2 * getMaxUploadBytes() + 128_000
    ) {
      return errorResponse("The combined upload is too large. Use smaller PDF or DOCX files.", 413, "REQUEST_TOO_LARGE");
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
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

    const message = error instanceof Error ? error.message : "Unknown comparison error";
    if (/AI input limit|characters; the configured AI input limit/i.test(message)) {
      return errorResponse("The documents are too long to compare in one request. Split them into smaller files.", 413, "AI_INPUT_TOO_LARGE");
    }
    console.error("[ContractClear AI] Version comparison failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The contract versions could not be compared right now. Please try again shortly.", 500, "COMPARISON_FAILED");
  }
}
````

### `src/app/api/chat/route.ts`

````ts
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
````

### `src/app/api/paystack/initialize/route.ts`

````ts
import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import {
  assertPaystackPlan,
  getPaystackTierAmount,
  initializePaystackTransaction,
  PaystackServiceError,
  PaystackTierSchema,
} from "@/lib/paystack";
import { connectToDatabase } from "@/lib/mongodb";
import PaymentIntent from "@/models/PaymentIntent";

export const runtime = "nodejs";

const InitializeRequestSchema = z.object({
  tier: PaystackTierSchema,
  email: z.string().trim().email().max(254).optional(),
});
const PAYMENT_INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function callbackUrl(): string {
  const explicit = process.env.PAYSTACK_CALLBACK_URL?.trim();
  if (explicit) {
    const parsed = new URL(explicit);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
      throw new PaystackServiceError("The Paystack callback URL must use HTTPS.", 503);
    }
    return parsed.toString();
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!appUrl) throw new PaystackServiceError("NEXT_PUBLIC_APP_URL is not configured.", 503);
  const parsed = new URL(appUrl);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
    throw new PaystackServiceError("NEXT_PUBLIC_APP_URL must use HTTPS in production.", 503);
  }
  parsed.pathname = "/";
  parsed.searchParams.set("payment", "return");
  return parsed.toString();
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    const rateKey = user
      ? `payment-init:user:${String(user._id)}`
      : `payment-init:ip:${getClientAddress(request.headers)}`;
    const limit = checkRateLimit(rateKey, 8, 60 * 60 * 1000);
    if (!limit.allowed) {
      return errorResponse("Too many payment attempts. Please wait before trying again.", 429, "RATE_LIMITED", {
        "Retry-After": String(limit.retryAfterSeconds),
      });
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 16_000) {
      return errorResponse("Payment request is too large.", 413, "REQUEST_TOO_LARGE");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON");
    }
    const parsed = InitializeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse("Choose a valid plan and enter a valid email address.", 400, "INVALID_PAYMENT_REQUEST");
    }

    const { tier } = parsed.data;
    if (tier !== "guest_scan" && !user) {
      return errorResponse("Sign in before purchasing a monthly or Lifetime plan.", 401, "AUTHENTICATION_REQUIRED");
    }

    const email = user?.email?.toLowerCase() ?? parsed.data.email?.toLowerCase();
    if (!email) {
      return errorResponse("Enter an email address to receive your one-off scan payment receipt.", 400, "EMAIL_REQUIRED");
    }

    let planCode: string | undefined;
    if (tier === "basic" || tier === "pro") {
      planCode = await assertPaystackPlan(tier);
    }

    const appMetadata: Record<string, unknown> = {
      product: "contract-clear-ai",
      tier,
      ...(user ? { userId: String(user._id) } : {}),
    };
    const transaction = await initializePaystackTransaction({
      email,
      tier,
      planCode,
      callbackUrl: callbackUrl(),
      metadata: appMetadata,
    });

    if (tier === "guest_scan") {
      await connectToDatabase();
      await PaymentIntent.create({
        reference: transaction.reference,
        email,
        tier: "guest_scan",
        amount: getPaystackTierAmount("guest_scan"),
        currency: "NGN",
        status: "pending",
        userId: user ? new Types.ObjectId(String(user._id)) : null,
        expiresAt: new Date(Date.now() + PAYMENT_INTENT_TTL_MS),
      });
    }

    return successResponse({
      tier,
      reference: transaction.reference,
      authorizationUrl: transaction.authorizationUrl,
      accessCode: transaction.accessCode,
      amountKobo: transaction.amount,
      currency: "NGN",
    });
  } catch (error) {
    if (error instanceof PaystackServiceError) {
      return errorResponse(error.message, error.statusCode, "PAYMENT_SERVICE_UNAVAILABLE");
    }
    if (error instanceof Error && error.message.includes("Invalid URL")) {
      return errorResponse("The payment callback URL is not configured correctly.", 503, "PAYMENT_URL_NOT_CONFIGURED");
    }
    console.error("[ContractClear AI] Paystack initialization failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Payment could not be started right now. Please try again shortly.", 502, "PAYMENT_INITIALIZATION_FAILED");
  }
}
````

### `src/app/api/paystack/webhook/route.ts`

````ts
import { Types, type HydratedDocument } from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import {
  getPaystackTierAmount,
  paystackSignatureIsValid,
  PAYSTACK_TIERS,
  type PaystackTier,
} from "@/lib/paystack";
import PaystackEvent from "@/models/PaystackEvent";
import PaymentIntent from "@/models/PaymentIntent";
import User, { USER_PLAN_LIMITS, type UserPlan, type UserRecord } from "@/models/User";

export const runtime = "nodejs";

const WebhookSchema = z.object({
  event: z.string().trim().min(1).max(100),
  data: z.record(z.string(), z.unknown()),
}).passthrough();
const EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const PAYMENT_INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function nestedString(record: Record<string, unknown>, key: string): string | null {
  return stringValue(record[key]);
}

function nestedRecord(record: Record<string, unknown>, key: string): Record<string, unknown> {
  return asRecord(record[key]);
}

function customerEmail(data: Record<string, unknown>): string | null {
  return nestedString(nestedRecord(data, "customer"), "email")?.toLowerCase() ?? null;
}

function customerCode(data: Record<string, unknown>): string | null {
  return nestedString(nestedRecord(data, "customer"), "customer_code");
}

function subscriptionData(data: Record<string, unknown>): Record<string, unknown> {
  return nestedRecord(data, "subscription");
}

function planCode(data: Record<string, unknown>): string | null {
  const plan = nestedRecord(data, "plan");
  const subscriptionPlan = nestedRecord(subscriptionData(data), "plan");
  return (
    nestedString(plan, "plan_code") ??
    nestedString(subscriptionPlan, "plan_code") ??
    nestedString(data, "plan_code")
  );
}

function subscriptionCode(data: Record<string, unknown>): string | null {
  return (
    nestedString(data, "subscription_code") ??
    nestedString(subscriptionData(data), "subscription_code")
  );
}

function resolveTier(data: Record<string, unknown>, metadata: Record<string, unknown>): PaystackTier | null {
  const rawTier = stringValue(metadata.tier);
  if (rawTier && (PAYSTACK_TIERS as readonly string[]).includes(rawTier)) return rawTier as PaystackTier;

  const code = planCode(data);
  if (code && code === process.env.PAYSTACK_PLAN_BASIC_CODE?.trim()) return "basic";
  if (code && code === process.env.PAYSTACK_PLAN_PRO_CODE?.trim()) return "pro";
  return null;
}

async function resolveChargeTier(
  data: Record<string, unknown>,
  metadata: Record<string, unknown>,
): Promise<PaystackTier | null> {
  const directTier = resolveTier(data, metadata);
  if (directTier) return directTier;

  // Recurring charge payloads can omit custom metadata; recover the tier from the subscription
  // already recorded from subscription.create and its verified plan code.
  await connectToDatabase();
  const user = await findUserForEvent(data, metadata);
  const basicCode = process.env.PAYSTACK_PLAN_BASIC_CODE?.trim();
  const proCode = process.env.PAYSTACK_PLAN_PRO_CODE?.trim();
  if (basicCode && user?.paystackPlanCode === basicCode) return "basic";
  if (proCode && user?.paystackPlanCode === proCode) return "pro";
  return null;
}

function parseDate(value: unknown): Date | null {
  const candidate = stringValue(value);
  if (!candidate) return null;
  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date;
}

function paidAt(data: Record<string, unknown>): Date {
  return parseDate(data.paid_at) ?? new Date();
}

function nextPaymentDate(data: Record<string, unknown>): Date | null {
  const subscription = subscriptionData(data);
  return parseDate(subscription.next_payment_date) ?? parseDate(data.next_payment_date);
}

function getEventReference(data: Record<string, unknown>): string | null {
  const numericId = typeof data.id === "number" && Number.isFinite(data.id) ? String(data.id) : null;
  return nestedString(data, "reference") ?? subscriptionCode(data) ?? nestedString(data, "id") ?? numericId;
}

async function findUserForEvent(
  data: Record<string, unknown>,
  metadata: Record<string, unknown>,
): Promise<HydratedDocument<UserRecord> | null> {
  const metadataUserId = stringValue(metadata.userId);
  if (metadataUserId && Types.ObjectId.isValid(metadataUserId)) {
    const found = await User.findById(metadataUserId).exec();
    if (found) return found;
  }

  const subscription = subscriptionCode(data);
  if (subscription) {
    const found = await User.findOne({ paystackSubscriptionCode: subscription }).exec();
    if (found) return found;
  }

  const code = customerCode(data);
  if (code) {
    const found = await User.findOne({ paystackCustomerCode: code }).exec();
    if (found) return found;
  }

  const email = customerEmail(data);
  return email ? User.findOne({ email }).exec() : null;
}

async function grantGuestScan(data: Record<string, unknown>, metadata: Record<string, unknown>): Promise<void> {
  const reference = nestedString(data, "reference");
  const email = customerEmail(data);
  const expectedAmount = getPaystackTierAmount("guest_scan");
  if (
    !reference ||
    !email ||
    Number(data.amount) !== expectedAmount ||
    stringValue(data.currency) !== "NGN"
  ) {
    return;
  }

  const rawUserId = stringValue(metadata.userId);
  const userId = rawUserId && Types.ObjectId.isValid(rawUserId) ? new Types.ObjectId(rawUserId) : null;
  await connectToDatabase();
  let intent = await PaymentIntent.findOne({ reference }).exec();

  if (!intent) {
    try {
      intent = await PaymentIntent.create({
        reference,
        email,
        tier: "guest_scan",
        amount: expectedAmount,
        currency: "NGN",
        status: "paid",
        userId,
        expiresAt: new Date(Date.now() + PAYMENT_INTENT_TTL_MS),
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      intent = await PaymentIntent.findOne({ reference }).exec();
    }
  }

  if (!intent || intent.expiresAt.getTime() <= Date.now()) return;
  if (intent.userId && userId && String(intent.userId) !== String(userId)) return;
  if (intent.email.toLowerCase() !== email) return;

  if (intent.status === "pending") {
    await PaymentIntent.updateOne(
      { _id: intent._id, status: "pending" },
      { $set: { status: "paid" } },
    ).exec();
  }
}

async function activatePlan(
  tier: "basic" | "pro" | "lifetime",
  data: Record<string, unknown>,
  metadata: Record<string, unknown>,
): Promise<void> {
  const reference = nestedString(data, "reference");
  const amount = Number(data.amount);
  const currency = stringValue(data.currency);
  if (!reference || amount !== getPaystackTierAmount(tier) || currency !== "NGN") return;

  await connectToDatabase();
  const user = await findUserForEvent(data, metadata);
  if (!user) return;

  const paymentDate = paidAt(data);
  const receivedNextDate = nextPaymentDate(data);
  const fallbackRenewal = new Date(paymentDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  const renewsAt = receivedNextDate && receivedNextDate.getTime() > paymentDate.getTime()
    ? receivedNextDate
    : fallbackRenewal;
  const plan: UserPlan = tier;
  const code = planCode(data);
  const subscription = subscriptionData(data);
  const nextCustomerCode = customerCode(data);
  const nextSubscriptionCode = subscriptionCode(data);

  await User.updateOne(
    {
      _id: user._id,
      lastPaystackReference: { $ne: reference },
      $or: [
        { paystackLastPaidAt: null },
        { paystackLastPaidAt: { $lte: paymentDate } },
      ],
    },
    {
      $set: {
        plan,
        scanQuota: USER_PLAN_LIMITS[plan],
        scansUsed: 0,
        quotaResetsAt: renewsAt,
        planExpiresAt: tier === "lifetime" ? null : renewsAt,
        paystackCustomerCode: nextCustomerCode ?? user.paystackCustomerCode ?? null,
        paystackSubscriptionCode:
          tier === "lifetime" ? null : nextSubscriptionCode ?? user.paystackSubscriptionCode ?? null,
        paystackPlanCode: code ?? nestedString(subscription, "plan_code") ?? null,
        lastPaystackReference: reference,
        paystackLastPaidAt: paymentDate,
      },
    },
  ).exec();
}

async function rememberSubscription(data: Record<string, unknown>, metadata: Record<string, unknown>): Promise<void> {
  await connectToDatabase();
  const user = await findUserForEvent(data, metadata);
  if (!user) return;

  const update: Record<string, unknown> = {};
  const customer = customerCode(data);
  const subscription = subscriptionCode(data);
  const plan = planCode(data);
  if (customer) update.paystackCustomerCode = customer;
  if (subscription) update.paystackSubscriptionCode = subscription;
  if (plan) update.paystackPlanCode = plan;
  if (Object.keys(update).length) await User.updateOne({ _id: user._id }, { $set: update }).exec();
}

async function noteSubscriptionEnd(data: Record<string, unknown>, metadata: Record<string, unknown>): Promise<void> {
  await connectToDatabase();
  const user = await findUserForEvent(data, metadata);
  if (!user || !["basic", "pro"].includes(user.plan)) return;

  const nextDate = nextPaymentDate(data);
  const accessEndsAt = nextDate && nextDate.getTime() > Date.now() ? nextDate : new Date();
  await User.updateOne(
    { _id: user._id, plan: { $in: ["basic", "pro"] } },
    {
      $set: { planExpiresAt: accessEndsAt },
      $unset: { paystackSubscriptionCode: "" },
    },
  ).exec();
}

async function handlePaystackEvent(event: string, data: Record<string, unknown>): Promise<void> {
  const metadata = asRecord(data.metadata);

  if (event === "charge.success") {
    const tier = await resolveChargeTier(data, metadata);
    if (tier === "guest_scan") {
      await grantGuestScan(data, metadata);
      return;
    }
    if (tier === "basic" || tier === "pro" || tier === "lifetime") {
      await activatePlan(tier, data, metadata);
    }
    return;
  }

  if (event === "subscription.create") {
    await rememberSubscription(data, metadata);
    return;
  }

  if (event === "subscription.disable" || event === "subscription.not_renew") {
    await noteSubscriptionEnd(data, metadata);
  }
  // Failed invoices do not extend access; the existing paid-through date is enforced on requests.
}

async function claimWebhookEvent(eventKey: string, eventName: string, reference: string | null): Promise<boolean> {
  const now = new Date();
  try {
    await PaystackEvent.create({
      eventKey,
      eventName,
      reference,
      status: "received",
      expiresAt: new Date(now.getTime() + EVENT_RETENTION_MS),
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }

  const claimed = await PaystackEvent.findOneAndUpdate(
    {
      eventKey,
      $or: [
        { status: { $in: ["received", "failed"] } },
        { status: "processing", leaseUntil: { $lte: now } },
      ],
    },
    {
      $set: { status: "processing", leaseUntil: new Date(now.getTime() + 60_000) },
    },
    { new: true },
  ).exec();
  return Boolean(claimed);
}

export async function POST(request: Request): Promise<NextResponse> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 1_000_000) {
    return errorResponse("Webhook request is too large.", 413, "WEBHOOK_TOO_LARGE");
  }
  if (!process.env.PAYSTACK_SECRET_KEY?.trim()) {
    return errorResponse("Paystack webhook verification is not configured.", 503, "PAYSTACK_NOT_CONFIGURED");
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse("Webhook body could not be read.", 400, "INVALID_WEBHOOK_BODY");
  }
  if (!paystackSignatureIsValid(rawBody, request.headers.get("x-paystack-signature"))) {
    return errorResponse("Webhook signature is invalid.", 401, "INVALID_WEBHOOK_SIGNATURE");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return errorResponse("Webhook body is not valid JSON.", 400, "INVALID_WEBHOOK_JSON");
  }
  const parsed = WebhookSchema.safeParse(payload);
  if (!parsed.success) {
    return errorResponse("Webhook payload is invalid.", 400, "INVALID_WEBHOOK_PAYLOAD");
  }

  const eventName = parsed.data.event;
  const data = parsed.data.data;
  const reference = getEventReference(data);
  const eventKey = `${eventName}:${reference ?? "unreferenced"}`.slice(0, 220);

  try {
    await connectToDatabase();
    const claimed = await claimWebhookEvent(eventKey, eventName, reference);
    if (!claimed) {
      const existing = await PaystackEvent.findOne({ eventKey }).lean().exec();
      if (existing?.status === "processed") return successResponse({ received: true, duplicate: true });
      return errorResponse("Webhook event is already being processed. Paystack may retry shortly.", 503, "WEBHOOK_IN_PROGRESS");
    }

    try {
      await handlePaystackEvent(eventName, data);
      await PaystackEvent.updateOne(
        { eventKey },
        { $set: { status: "processed", processedAt: new Date() }, $unset: { leaseUntil: "" } },
      ).exec();
      return successResponse({ received: true });
    } catch (error) {
      await PaystackEvent.updateOne(
        { eventKey },
        { $set: { status: "failed" }, $unset: { leaseUntil: "" } },
      ).exec();
      throw error;
    }
  } catch (error) {
    console.error("[ContractClear AI] Paystack webhook processing failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Webhook could not be processed. Paystack can retry this event.", 500, "WEBHOOK_PROCESSING_FAILED");
  }
}
````

### `src/lib/api-auth.ts`

````ts
import { Types } from "mongoose";
import { auth } from "@/auth";
import { connectToDatabase } from "@/lib/mongodb";
import User from "@/models/User";

export async function getCurrentUser() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !Types.ObjectId.isValid(userId)) return null;

  await connectToDatabase();
  let user = await User.findById(userId).exec();
  if (!user) return null;

  if (
    user.plan !== "free" &&
    user.plan !== "lifetime" &&
    user.planExpiresAt &&
    user.planExpiresAt.getTime() <= Date.now()
  ) {
    await User.updateOne(
      {
        _id: user._id,
        plan: { $in: ["guest", "basic", "pro"] },
        planExpiresAt: { $lte: new Date() },
      },
      {
        $set: {
          plan: "free",
          scanQuota: -1,
          scansUsed: 0,
          quotaResetsAt: null,
          planExpiresAt: null,
          contractVaultEnabled: false,
          paystackSubscriptionCode: null,
          paystackPlanCode: null,
        },
      },
    ).exec();
    user = await User.findById(userId).exec();
  }

  return user;
}

export function isProOrLifetime(plan: string | undefined | null): boolean {
  return plan === "pro" || plan === "lifetime";
}

export function isPaidFullScanPlan(plan: string | undefined | null): boolean {
  return plan === "guest" || plan === "basic" || plan === "pro" || plan === "lifetime";
}
````

### `src/lib/api-response.ts`

````ts
import { NextResponse } from "next/server";

export function errorResponse(
  message: string,
  status: number,
  code?: string,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(
    { error: message, ...(code ? { code } : {}) },
    {
      status,
      headers: { "Cache-Control": "no-store", ...extraHeaders },
    },
  );
}

export function successResponse<T>(body: T, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
````

### `src/lib/contract-catalog.ts`

````ts
import { z } from "zod";

export const CONTRACT_TYPES = [
  "Employment Agreement",
  "Freelance / Independent Contractor Service Agreement",
  "Non-Disclosure Agreement (Mutual / One-Way NDA)",
  "Tenancy / Lease Agreement",
  "Loan / Personal Loan Agreement",
  "Partnership Agreement",
  "Shareholders Agreement",
  "Service Level Agreement (SLA)",
  "Sales / Supply Agreement",
  "Consultancy Agreement",
  "Software / SaaS Agreement",
  "Other / Not Sure",
] as const;

export type ContractType = (typeof CONTRACT_TYPES)[number];

export const JURISDICTIONS = [
  "Nigeria (Federal)",
  "Nigeria (Lagos State)",
  "Nigeria (FCT Abuja)",
  "Delaware / United States",
  "England & Wales / United Kingdom",
  "International / Unspecified",
] as const;

export type ContractJurisdiction = (typeof JURISDICTIONS)[number];

export const ContractSelectionSchema = z.object({
  contractType: z.enum(CONTRACT_TYPES),
  jurisdiction: z.enum(JURISDICTIONS),
});
````

### `src/lib/document-extractor.ts`

````ts
import { extname } from "node:path";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export const DEFAULT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENT_PAGES = 200;
const DOCX_ESTIMATED_WORDS_PER_PAGE = 500;

export interface ExtractedPage {
  page: number;
  text: string;
}

export interface ExtractedDocument {
  fileName: string;
  fileType: "pdf" | "docx";
  pageCount: number;
  pageCountEstimated: boolean;
  pages: ExtractedPage[];
}

export interface ExtractDocumentOptions {
  /** If provided, extract only the first N pages for the free-tier page limit. */
  maxPages?: number;
}

/** Canonical source format shared by analysis, signed chat sessions, comparison, and citations. */
export function formatPagesAsDocumentText(pages: ExtractedPage[]): string {
  return pages
    .map((page) => `[PAGE ${page.page}]\n${page.text.trim()}`)
    .join("\n\n");
}

export class DocumentExtractionError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "DocumentExtractionError";
  }
}

export function getMaxUploadBytes(): number {
  const configured = Number(process.env.MAX_UPLOAD_BYTES);
  if (!Number.isSafeInteger(configured) || configured < 256 * 1024) {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  // Keep uploads below common serverless request-body limits, including multipart overhead.
  return Math.min(configured, DEFAULT_MAX_UPLOAD_BYTES);
}

export function sanitizeFileName(fileName: string): string {
  const withoutPath = fileName.replace(/^.*[\\/]/, "");
  const withoutControls = Array.from(withoutPath)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join("");
  const cleaned = withoutControls
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .slice(0, 180);
  return cleaned || "contract";
}

function countWords(value: string): number {
  return value.trim() ? value.trim().split(/\s+/).length : 0;
}

function splitLargeParagraph(paragraph: string): string[] {
  const words = paragraph.trim().split(/\s+/).filter(Boolean);
  const output: string[] = [];
  for (let start = 0; start < words.length; start += DOCX_ESTIMATED_WORDS_PER_PAGE) {
    output.push(words.slice(start, start + DOCX_ESTIMATED_WORDS_PER_PAGE).join(" "));
  }
  return output;
}

/**
 * DOCX does not carry dependable physical pagination without rendering it in a word processor.
 * Preserve explicit form-feed page breaks when present; otherwise use a clearly marked word-count
 * estimate instead of presenting a guessed value as an exact page count.
 */
function estimateDocxPages(text: string): string[] {
  const explicitPages = text.split(/\f/).map((page) => page.trim()).filter(Boolean);
  if (explicitPages.length > 1) return explicitPages;

  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const pages: string[] = [];
  let currentParagraphs: string[] = [];
  let currentWordCount = 0;

  const flush = () => {
    if (currentParagraphs.length) pages.push(currentParagraphs.join("\n\n"));
    currentParagraphs = [];
    currentWordCount = 0;
  };

  for (const paragraph of paragraphs) {
    const paragraphWords = countWords(paragraph);
    if (paragraphWords > DOCX_ESTIMATED_WORDS_PER_PAGE) {
      flush();
      pages.push(...splitLargeParagraph(paragraph));
      continue;
    }

    if (
      currentParagraphs.length > 0 &&
      currentWordCount + paragraphWords > DOCX_ESTIMATED_WORDS_PER_PAGE
    ) {
      flush();
    }
    currentParagraphs.push(paragraph);
    currentWordCount += paragraphWords;
  }
  flush();

  return pages.length ? pages : [text.trim()];
}

function ensureDocumentHasText(pages: ExtractedPage[]): void {
  if (!pages.some((page) => page.text.trim().length > 0)) {
    throw new DocumentExtractionError(
      "No selectable text was found. This may be a scanned image-only document; use a text-based PDF or DOCX.",
      422,
      "NO_EXTRACTABLE_TEXT",
    );
  }
}

export async function extractContractDocument(
  file: File,
  options: ExtractDocumentOptions = {},
): Promise<ExtractedDocument> {
  if (file.size <= 0) {
    throw new DocumentExtractionError("The uploaded file is empty.", 400, "EMPTY_FILE");
  }
  if (file.size > getMaxUploadBytes()) {
    throw new DocumentExtractionError(
      `The file is too large. The current upload limit is ${Math.floor(getMaxUploadBytes() / (1024 * 1024))} MB.`,
      413,
      "FILE_TOO_LARGE",
    );
  }

  const fileName = sanitizeFileName(file.name || "contract");
  const extension = extname(fileName).toLowerCase();
  if (extension !== ".pdf" && extension !== ".docx") {
    throw new DocumentExtractionError(
      "Unsupported file type. Upload a PDF or DOCX contract.",
      415,
      "UNSUPPORTED_FILE_TYPE",
    );
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
  } catch {
    throw new DocumentExtractionError("The uploaded file could not be read.", 400, "FILE_READ_FAILED");
  }

  if (extension === ".pdf") {
    if (bytes.length < 5 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new DocumentExtractionError("The file does not have a valid PDF signature.", 415, "INVALID_PDF");
    }

    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      const info = await parser.getInfo();
      const pageCount = Number(info.total);
      if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
        throw new DocumentExtractionError("The PDF has no readable pages.", 422, "INVALID_PDF_PAGES");
      }
      if (pageCount > MAX_DOCUMENT_PAGES) {
        throw new DocumentExtractionError(
          `Documents over ${MAX_DOCUMENT_PAGES} pages are not supported yet. Split the file and try again.`,
          413,
          "TOO_MANY_PAGES",
        );
      }

      const result = await parser.getText(
        options.maxPages ? { first: options.maxPages } : undefined,
      );
      const pages = result.pages.map((page) => ({
        page: Number(page.num),
        text: String(page.text ?? "").trim(),
      }));
      ensureDocumentHasText(pages);
      return {
        fileName,
        fileType: "pdf",
        pageCount,
        pageCountEstimated: false,
        pages,
      };
    } catch (error) {
      if (error instanceof DocumentExtractionError) throw error;
      throw new DocumentExtractionError(
        "The PDF could not be read. It may be encrypted, damaged, or use unsupported encoding.",
        422,
        "PDF_PARSE_FAILED",
      );
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  }

  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new DocumentExtractionError("The file does not have a valid DOCX signature.", 415, "INVALID_DOCX");
  }

  let rawText: string;
  try {
    const result = await mammoth.extractRawText({ buffer: bytes });
    rawText = result.value.split(String.fromCharCode(0)).join("").replace(/\r\n?/g, "\n").trim();
  } catch {
    throw new DocumentExtractionError(
      "The DOCX could not be read. Re-save it as a standard Microsoft Word DOCX file and try again.",
      422,
      "DOCX_PARSE_FAILED",
    );
  }

  if (!rawText) {
    throw new DocumentExtractionError("No readable text was found in this DOCX file.", 422, "NO_EXTRACTABLE_TEXT");
  }

  const estimatedPages = estimateDocxPages(rawText);
  if (estimatedPages.length > MAX_DOCUMENT_PAGES) {
    throw new DocumentExtractionError(
      `Documents over ${MAX_DOCUMENT_PAGES} estimated pages are not supported yet. Split the file and try again.`,
      413,
      "TOO_MANY_PAGES",
    );
  }

  const selectedPages = options.maxPages
    ? estimatedPages.slice(0, options.maxPages)
    : estimatedPages;
  const pages = selectedPages.map((text, index) => ({ page: index + 1, text }));
  ensureDocumentHasText(pages);

  return {
    fileName,
    fileType: "docx",
    pageCount: estimatedPages.length,
    pageCountEstimated: true,
    pages,
  };
}
````

### `src/lib/document-session.ts`

````ts
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export interface DocumentSessionClaims {
  version: 1;
  reportId: string;
  ownerId: string;
  documentHash: string;
  expiresAt: number;
}

function getSigningSecret(): string {
  const secret = process.env.ANALYSIS_SESSION_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Set AUTH_SECRET (at least 32 characters) or ANALYSIS_SESSION_SECRET before enabling document sessions.");
  }
  return secret;
}

export function assertDocumentSessionSecretConfigured(): void {
  getSigningSecret();
}

function hashDocument(documentText: string): string {
  return createHash("sha256").update(documentText, "utf8").digest("hex");
}

function sign(payload: string): string {
  return createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
}

export function createDocumentSessionToken(input: {
  reportId: string;
  ownerId: string;
  documentText: string;
  ttlMilliseconds?: number;
}): string {
  const claims: DocumentSessionClaims = {
    version: 1,
    reportId: input.reportId,
    ownerId: input.ownerId,
    documentHash: hashDocument(input.documentText),
    expiresAt: Date.now() + (input.ttlMilliseconds ?? 24 * 60 * 60 * 1000),
  };
  const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** Verify that browser-held source text is the exact text returned by a recent analysis. */
export function verifyDocumentSessionToken(input: {
  token: string;
  reportId: string;
  ownerId: string;
  documentText: string;
}): boolean {
  try {
    if (input.token.length > 4096) return false;
    const parts = input.token.split(".");
    if (parts.length !== 2) return false;
    const [payload, suppliedSignature] = parts;
    const expectedSignature = sign(payload);
    const supplied = Buffer.from(suppliedSignature, "base64url");
    const expected = Buffer.from(expectedSignature, "base64url");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;

    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as DocumentSessionClaims;
    if (
      claims.version !== 1 ||
      claims.reportId !== input.reportId ||
      claims.ownerId !== input.ownerId ||
      !Number.isSafeInteger(claims.expiresAt) ||
      claims.expiresAt <= Date.now() ||
      !/^[a-f0-9]{64}$/i.test(claims.documentHash)
    ) {
      return false;
    }

    const claimedHash = Buffer.from(claims.documentHash, "hex");
    const currentHash = Buffer.from(hashDocument(input.documentText), "hex");
    return claimedHash.length === currentHash.length && timingSafeEqual(claimedHash, currentHash);
  } catch {
    return false;
  }
}
````

### `src/lib/email.ts`

````ts
import { randomBytes } from "node:crypto";

export class EmailDeliveryError extends Error {
  constructor(message: string, public readonly statusCode = 503) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

function applicationUrl(): URL {
  const value = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!value) throw new EmailDeliveryError("The application URL is not configured.", 503);
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost")) {
      throw new Error("Production application URLs must use HTTPS.");
    }
    return url;
  } catch {
    throw new EmailDeliveryError("The application URL is not configured correctly.", 503);
  }
}

export function createRawVerificationToken(): string {
  return randomBytes(32).toString("hex");
}

export async function sendVerificationEmail(input: {
  to: string;
  name: string;
  rawToken: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    throw new EmailDeliveryError("Email verification is not configured. Set RESEND_API_KEY and EMAIL_FROM.", 503);
  }

  const verifyUrl = new URL("/api/auth/verify-email", applicationUrl());
  // A URL fragment is not sent in HTTP requests or routine access logs; the verification page
  // posts the one-time token in a same-origin JSON request.
  verifyUrl.hash = `token=${input.rawToken}`;
  const safeName = escapeHtml(input.name);
  const link = verifyUrl.toString();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: "Verify your Hizaki Labs ContractClear AI account",
      text: `Hello ${input.name},\n\nVerify your email address to activate your ContractClear AI account: ${link}\n\nThis link expires in 24 hours. If you did not create this account, you can ignore this message.`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#14251d;max-width:560px;margin:0 auto;padding:24px"><p style="color:#2b8b63;font-weight:700">HIZAKI LABS</p><h1 style="font-size:24px">Verify your email</h1><p>Hello ${safeName},</p><p>Confirm this email address to activate your ContractClear AI account.</p><p><a href="${link}" style="display:inline-block;background:#1f7956;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px">Verify email address</a></p><p style="font-size:13px;color:#5f6e66">This link expires in 24 hours. If you did not create this account, you can ignore this message.</p><p style="font-size:12px;color:#78857f">ContractClear AI provides informational contract analysis, not formal legal advice.</p></div>`,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new EmailDeliveryError("The verification email could not be sent. Please try again later.", 503);
  }
}
````

### `src/lib/plan-access.ts`

````ts
import type { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import User, { type UserPlan } from "@/models/User";

const MONTHLY_SCAN_PLANS: UserPlan[] = ["basic", "pro", "lifetime"];
const RESERVABLE_PLANS: UserPlan[] = ["guest", ...MONTHLY_SCAN_PLANS];

export interface PlanScanReservation {
  userId: Types.ObjectId;
  plan: UserPlan;
}

function plusThirtyDays(date: Date): Date {
  return new Date(date.getTime() + 30 * 24 * 60 * 60 * 1000);
}

async function ensureQuotaPeriod(user: {
  _id: Types.ObjectId;
  plan: UserPlan;
  quotaResetsAt?: Date | null;
}): Promise<void> {
  const now = new Date();
  if (user.quotaResetsAt && user.quotaResetsAt.getTime() > now.getTime()) return;

  const filter: Record<string, unknown> = {
    _id: user._id,
    plan: { $in: MONTHLY_SCAN_PLANS },
  };
  if (user.quotaResetsAt) filter.quotaResetsAt = { $lte: now };
  else filter.quotaResetsAt = null;

  await User.updateOne(
    filter,
    { $set: { scansUsed: 0, quotaResetsAt: plusThirtyDays(now) } },
  ).exec();
}

/** Atomically reserve one paid-plan scan, preventing concurrent requests from overspending quota. */
export async function reservePlanScan(user: {
  _id: Types.ObjectId;
  plan: UserPlan;
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt?: Date | null;
}): Promise<PlanScanReservation | null> {
  if (!RESERVABLE_PLANS.includes(user.plan)) return null;
  await connectToDatabase();

  if (MONTHLY_SCAN_PLANS.includes(user.plan)) {
    await ensureQuotaPeriod(user);
  }

  const reserved = await User.findOneAndUpdate(
    {
      _id: user._id,
      plan: user.plan,
      $expr: { $lt: ["$scansUsed", "$scanQuota"] },
    },
    { $inc: { scansUsed: 1 } },
    { new: true },
  ).exec();

  return reserved ? { userId: reserved._id, plan: reserved.plan } : null;
}

/** Return an unused reservation after parsing, provider, or persistence failure. */
export async function releasePlanScan(reservation: PlanScanReservation | null): Promise<void> {
  if (!reservation) return;
  await connectToDatabase();
  await User.updateOne(
    {
      _id: reservation.userId,
      plan: { $in: RESERVABLE_PLANS },
      scansUsed: { $gt: 0 },
    },
    { $inc: { scansUsed: -1 } },
  ).exec();
}
````

### `src/lib/paystack.ts`

````ts
import { createHmac, timingSafeEqual } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import PaymentIntent from "@/models/PaymentIntent";

export const PAYSTACK_TIERS = ["guest_scan", "basic", "pro", "lifetime"] as const;
export const PaystackTierSchema = z.enum(PAYSTACK_TIERS);
export type PaystackTier = (typeof PAYSTACK_TIERS)[number];

const PAYSTACK_API_BASE = "https://api.paystack.co";
const PAYMENT_INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class PaystackServiceError extends Error {
  constructor(message: string, public readonly statusCode = 503) {
    super(message);
    this.name = "PaystackServiceError";
  }
}

export class PaystackEntitlementError extends Error {
  constructor(message: string, public readonly statusCode = 402) {
    super(message);
    this.name = "PaystackEntitlementError";
  }
}

function envAmount(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new PaystackServiceError(`${name} must be a positive whole number of kobo.`, 503);
  }
  return value;
}

export function getPaystackTierAmount(tier: PaystackTier): number {
  switch (tier) {
    case "guest_scan":
      return envAmount("PAYSTACK_GUEST_SCAN_AMOUNT_KOBO", 150_000);
    case "basic":
      return envAmount("PAYSTACK_BASIC_AMOUNT_KOBO", 200_000);
    case "pro":
      return envAmount("PAYSTACK_PRO_AMOUNT_KOBO", 400_000);
    case "lifetime":
      return envAmount("PAYSTACK_LIFETIME_AMOUNT_KOBO", 1_000_000);
  }
}

export function getPaystackPlanCode(tier: "basic" | "pro"): string | null {
  const code =
    tier === "basic"
      ? process.env.PAYSTACK_PLAN_BASIC_CODE
      : process.env.PAYSTACK_PLAN_PRO_CODE;
  const trimmed = code?.trim();
  return trimmed && !/^PLN_(?:your|replace|example)/i.test(trimmed) ? trimmed : null;
}

export function getPaystackApiKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) throw new PaystackServiceError("Paystack is not configured on the server.", 503);
  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function readPaystackResponse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new PaystackServiceError("Paystack returned an unreadable response.", 502);
  }

  if (!response.ok) {
    const message = isRecord(body) && typeof body.message === "string" ? body.message : "Payment request failed.";
    throw new PaystackServiceError(message.slice(0, 240), response.status >= 500 ? 502 : 400);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new PaystackServiceError("Paystack returned a response in an unexpected format.", 502);
  }
  return parsed.data;
}

const PaystackPlanResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({
    amount: z.number().int(),
    currency: z.string(),
    interval: z.string(),
  }),
});

/** Confirm the configured Paystack subscription plan exactly matches the app's monthly price. */
export async function assertPaystackPlan(tier: "basic" | "pro"): Promise<string> {
  const planCode = getPaystackPlanCode(tier);
  if (!planCode) {
    throw new PaystackServiceError(`Paystack ${tier} monthly plan code is not configured.`, 503);
  }

  const response = await fetch(`${PAYSTACK_API_BASE}/plan/${encodeURIComponent(planCode)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${getPaystackApiKey()}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const result = await readPaystackResponse(response, PaystackPlanResponseSchema);
  const expectedAmount = getPaystackTierAmount(tier);
  if (
    !result.status ||
    result.data.amount !== expectedAmount ||
    result.data.currency !== "NGN" ||
    result.data.interval.toLowerCase() !== "monthly"
  ) {
    throw new PaystackServiceError(
      `The configured Paystack ${tier} plan must be NGN ${expectedAmount / 100} per month.`,
      503,
    );
  }
  return planCode;
}

const InitializeResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({
    authorization_url: z.string().url(),
    access_code: z.string(),
    reference: z.string().min(1),
  }),
});

export interface InitializePaystackInput {
  email: string;
  tier: PaystackTier;
  metadata: Record<string, unknown>;
  callbackUrl: string;
  planCode?: string;
}

export interface InitializedPaystackTransaction {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amount: number;
}

export async function initializePaystackTransaction(
  input: InitializePaystackInput,
): Promise<InitializedPaystackTransaction> {
  const amount = getPaystackTierAmount(input.tier);
  const body: Record<string, unknown> = {
    email: input.email,
    currency: "NGN",
    callback_url: input.callbackUrl,
    metadata: input.metadata,
  };

  // With a plan code, Paystack bills the plan amount. The caller verifies that plan before here.
  if (input.planCode) body.plan = input.planCode;
  else body.amount = amount;

  const response = await fetch(`${PAYSTACK_API_BASE}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getPaystackApiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const result = await readPaystackResponse(response, InitializeResponseSchema);
  if (!result.status) throw new PaystackServiceError("Paystack could not initialize the payment.", 502);

  return {
    authorizationUrl: result.data.authorization_url,
    accessCode: result.data.access_code,
    reference: result.data.reference,
    amount,
  };
}

export interface VerifiedPaystackTransaction {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string | null;
  metadata?: unknown;
  customer?: { email?: string | null };
}

const VerifyResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({
    status: z.string(),
    reference: z.string(),
    amount: z.number().int(),
    currency: z.string(),
    paid_at: z.string().nullable().optional(),
    metadata: z.unknown().optional(),
    customer: z.object({ email: z.string().nullable().optional() }).passthrough().optional(),
  }).passthrough(),
});

export async function verifyPaystackTransaction(
  reference: string,
): Promise<VerifiedPaystackTransaction> {
  const safeReference = reference.trim();
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(safeReference)) {
    throw new PaystackEntitlementError("The payment reference is invalid.", 400);
  }

  const response = await fetch(
    `${PAYSTACK_API_BASE}/transaction/verify/${encodeURIComponent(safeReference)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${getPaystackApiKey()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    },
  );
  const result = await readPaystackResponse(response, VerifyResponseSchema);
  if (!result.status || result.data.reference !== safeReference) {
    throw new PaystackEntitlementError("The payment reference could not be verified.", 402);
  }
  return result.data;
}

export function paystackSignatureIsValid(rawBody: string, signature: string | null): boolean {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret || !signature || !/^[a-f\d]{128}$/i.test(signature)) return false;

  const expected = Buffer.from(
    // Paystack webhooks are signed with HMAC-SHA512 over the exact raw request body.
    createHmac("sha512", secret).update(rawBody, "utf8").digest("hex"),
    "hex",
  );
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function metadataObject(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
}

function safeDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addIntentTtl(date: Date): Date {
  return new Date(date.getTime() + PAYMENT_INTENT_TTL_MS);
}

/** Verify a one-off Paystack scan purchase and atomically consume it exactly once. */
export async function consumeGuestScanPass(input: {
  reference: string;
  email?: string | null;
  userId?: string | null;
}): Promise<{ reference: string; email: string }> {
  const transaction = await verifyPaystackTransaction(input.reference);
  const metadata = metadataObject(transaction.metadata);
  const metadataTier = metadata.tier;
  const expectedAmount = getPaystackTierAmount("guest_scan");

  if (
    transaction.status.toLowerCase() !== "success" ||
    transaction.amount !== expectedAmount ||
    transaction.currency !== "NGN" ||
    metadataTier !== "guest_scan"
  ) {
    throw new PaystackEntitlementError("This Paystack payment is not a confirmed single-scan purchase.", 402);
  }

  const paidAt = safeDate(transaction.paid_at);
  if (paidAt && Date.now() - paidAt.getTime() > PAYMENT_INTENT_TTL_MS) {
    throw new PaystackEntitlementError("This single-scan payment reference has expired.", 410);
  }

  const transactionUserId =
    typeof metadata.userId === "string" && Types.ObjectId.isValid(metadata.userId)
      ? metadata.userId
      : null;
  if (transactionUserId && transactionUserId !== (input.userId ?? null)) {
    throw new PaystackEntitlementError("This payment is linked to a different account.", 403);
  }

  const transactionEmail = transaction.customer?.email?.trim().toLowerCase() || input.email?.trim().toLowerCase();
  if (!transactionEmail) {
    throw new PaystackEntitlementError("The verified payment does not contain a customer email.", 402);
  }
  if (input.email && transactionEmail !== input.email.trim().toLowerCase()) {
    throw new PaystackEntitlementError("The payment email does not match the supplied email.", 403);
  }

  await connectToDatabase();
  let intent = await PaymentIntent.findOne({ reference: transaction.reference }).exec();
  if (!intent) {
    try {
      intent = await PaymentIntent.create({
        reference: transaction.reference,
        email: transactionEmail,
        tier: "guest_scan",
        amount: expectedAmount,
        currency: "NGN",
        status: "paid",
        userId: transactionUserId ? new Types.ObjectId(transactionUserId) : null,
        expiresAt: addIntentTtl(new Date()),
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      intent = await PaymentIntent.findOne({ reference: transaction.reference }).exec();
    }
  }

  if (!intent) throw new PaystackEntitlementError("The payment could not be reserved. Please retry.", 409);
  if (intent.expiresAt.getTime() <= Date.now()) {
    throw new PaystackEntitlementError("This single-scan payment reference has expired.", 410);
  }
  if (intent.status === "consumed") {
    throw new PaystackEntitlementError("This single-scan payment has already been used.", 409);
  }
  if (intent.userId && String(intent.userId) !== (input.userId ?? null)) {
    throw new PaystackEntitlementError("This payment is linked to a different account.", 403);
  }
  if (intent.email.toLowerCase() !== transactionEmail) {
    throw new PaystackEntitlementError("The verified payment email does not match this payment record.", 403);
  }

  if (intent.status === "pending") {
    await PaymentIntent.updateOne(
      { _id: intent._id, status: "pending" },
      { $set: { status: "paid" } },
    ).exec();
  }

  const consumed = await PaymentIntent.findOneAndUpdate(
    { _id: intent._id, status: "paid", expiresAt: { $gt: new Date() } },
    { $set: { status: "consumed", consumedAt: new Date() } },
    { new: true },
  ).exec();
  if (!consumed) {
    throw new PaystackEntitlementError("This single-scan payment has already been used or expired.", 409);
  }

  return { reference: transaction.reference, email: transactionEmail };
}

export async function restoreGuestScanPass(reference: string): Promise<void> {
  await connectToDatabase();
  await PaymentIntent.updateOne(
    { reference, status: "consumed" },
    { $set: { status: "paid", consumedAt: null } },
  ).exec();
}
````

### `src/lib/pii-scrubber.ts`

````ts
export type PiiCategory =
  | "BVN"
  | "NIN"
  | "BANK_ACCOUNT"
  | "PHONE"
  | "EMAIL"
  | "IDENTIFICATION";

export type PiiTokenMap = Record<string, string>;

export interface PiiScrubResult {
  text: string;
  /** Placeholder-to-original mapping. Keep server-side and never send it to an AI provider. */
  tokenMap: PiiTokenMap;
  detections: Record<PiiCategory, number>;
}

const emptyCounts = (): Record<PiiCategory, number> => ({
  BVN: 0,
  NIN: 0,
  BANK_ACCOUNT: 0,
  PHONE: 0,
  EMAIL: 0,
  IDENTIFICATION: 0,
});

function canonicalValue(category: PiiCategory, value: string): string {
  if (category === "EMAIL") return value.toLowerCase();
  return value.replace(/\D/g, "");
}

function replaceWholeMatches(
  input: string,
  pattern: RegExp,
  category: PiiCategory,
  tokenFor: (category: PiiCategory, original: string) => string,
): string {
  return input.replace(pattern, (original) => tokenFor(category, original));
}

function replaceCaptureGroup(
  input: string,
  pattern: RegExp,
  groupIndex: number,
  category: PiiCategory,
  tokenFor: (category: PiiCategory, original: string) => string,
): string {
  const matches = Array.from(input.matchAll(pattern));
  let output = input;

  for (const match of matches.reverse()) {
    const wholeMatch = match[0];
    const original = match[groupIndex];
    const matchIndex = match.index;
    if (!original || matchIndex === undefined) continue;

    const captureOffset = wholeMatch.indexOf(original);
    if (captureOffset < 0) continue;

    const start = matchIndex + captureOffset;
    const end = start + original.length;
    output = `${output.slice(0, start)}${tokenFor(category, original)}${output.slice(end)}`;
  }

  return output;
}

/**
 * Deterministically masks common Nigerian identity and contact data before text is sent to an
 * external model. The returned mapping contains the originals and must remain local to the
 * current server request (or the user's browser); do not persist it with the model request.
 *
 * A namespace can be supplied when masking more than one document in one operation so identical
 * token ordinals (for example EMAIL_1 in each comparison version) can never collide.
 */
export function scrubPii(input: string, tokenNamespace?: string): PiiScrubResult {
  const tokenMap: PiiTokenMap = {};
  const tokenByCanonicalValue = new Map<string, string>();
  const nextTokenNumber: Record<PiiCategory, number> = {
    BVN: 0,
    NIN: 0,
    BANK_ACCOUNT: 0,
    PHONE: 0,
    EMAIL: 0,
    IDENTIFICATION: 0,
  };
  const detections = emptyCounts();
  const safeNamespace = tokenNamespace?.replace(/[^A-Z0-9]/gi, "").toUpperCase();

  const tokenFor = (category: PiiCategory, original: string): string => {
    const key = `${category}:${canonicalValue(category, original)}`;
    const existing = tokenByCanonicalValue.get(key);
    if (existing) {
      detections[category] += 1;
      return existing;
    }

    nextTokenNumber[category] += 1;
    const namespacePart = safeNamespace ? `${safeNamespace}_` : "";
    const token = `<PII_${namespacePart}${category}_${nextTokenNumber[category]}>`;
    tokenByCanonicalValue.set(key, token);
    tokenMap[token] = original;
    detections[category] += 1;
    return token;
  };

  let text = input;

  // Prefer labeled identity/account fields so the same digit length is not misclassified.
  text = replaceCaptureGroup(
    text,
    /\bBVN\b\s*(?:number|no\.?|#)?\s*[:=-]?\s*((?:\d[\s-]*){10}\d)\b/gi,
    1,
    "BVN",
    tokenFor,
  );
  text = replaceCaptureGroup(
    text,
    /\bNIN\b\s*(?:number|no\.?|#)?\s*[:=-]?\s*((?:\d[\s-]*){10}\d)\b/gi,
    1,
    "NIN",
    tokenFor,
  );
  text = replaceCaptureGroup(
    text,
    /\bBank\s+Verification\s+Number\b\s*[:=-]?\s*((?:\d[\s-]*){10}\d)\b/gi,
    1,
    "BVN",
    tokenFor,
  );
  text = replaceCaptureGroup(
    text,
    /\bNational\s+Identification\s+Number\b\s*[:=-]?\s*((?:\d[\s-]*){10}\d)\b/gi,
    1,
    "NIN",
    tokenFor,
  );
  text = replaceCaptureGroup(
    text,
    /\b(?:bank\s+)?account\s*(?:number|no\.?|#|details)?\s*[:=-]?\s*((?:\d[\s-]*){9}\d)\b/gi,
    1,
    "BANK_ACCOUNT",
    tokenFor,
  );
  text = replaceCaptureGroup(
    text,
    /\b(?:acct\.?|a\/c)\s*(?:number|no\.?|#)?\s*[:=-]?\s*((?:\d[\s-]*){9}\d)\b/gi,
    1,
    "BANK_ACCOUNT",
    tokenFor,
  );

  text = replaceWholeMatches(
    text,
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    "EMAIL",
    tokenFor,
  );
  text = replaceWholeMatches(
    text,
    /(?<![\w])(?:\+?234[\s().-]*[1-9](?:[\s().-]*\d){9}|0[789](?:[\s().-]*\d){9})(?!\d)/g,
    "PHONE",
    tokenFor,
  );

  // Unlabeled 11-digit values may be BVN/NIN identifiers; mask them generically rather than guess.
  text = replaceWholeMatches(
    text,
    /(?<!\d)(?:\d[\s-]?){10}\d(?!\d)/g,
    "IDENTIFICATION",
    tokenFor,
  );
  // A standalone Nigerian bank-account-length value is masked as a privacy-first fallback.
  text = replaceWholeMatches(
    text,
    /(?<!\d)(?:\d[\s-]?){9}\d(?!\d)/g,
    "BANK_ACCOUNT",
    tokenFor,
  );

  return { text, tokenMap, detections };
}

/** Restore a scrubbed string while keeping placeholder matching literal and deterministic. */
export function restorePiiText(text: string, tokenMap: PiiTokenMap): string {
  return Object.entries(tokenMap)
    .sort(([left], [right]) => right.length - left.length)
    .reduce((restored, [token, original]) => {
      const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return restored.replace(new RegExp(escapedToken, "g"), () => original);
    }, text);
}

/** Recursively restore placeholders in model output before returning it to the local user. */
export function restorePii<T>(value: T, tokenMap: PiiTokenMap): T {
  if (typeof value === "string") {
    return restorePiiText(value, tokenMap) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => restorePii(item, tokenMap)) as T;
  }
  if (value && typeof value === "object") {
    const restoredEntries = Object.entries(value).map(([key, entry]) => [
      restorePiiText(key, tokenMap),
      restorePii(entry, tokenMap),
    ]);
    return Object.fromEntries(restoredEntries) as T;
  }
  return value;
}
````

### `src/lib/rate-limit.ts`

````ts
interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RateLimitState {
  buckets: Map<string, RateLimitBucket>;
}

declare global {
  var __contractClearAiRateLimitState: RateLimitState | undefined;
}

const state =
  globalThis.__contractClearAiRateLimitState ??
  (globalThis.__contractClearAiRateLimitState = { buckets: new Map<string, RateLimitBucket>() });

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Small process-local burst limiter. It is useful as a first line of defense, but serverless
 * deployments should also configure an edge/WAF or a shared rate-limit store for global limits.
 */
export function checkRateLimit(key: string, limit: number, windowMilliseconds: number): RateLimitResult {
  const now = Date.now();
  let bucket = state.buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMilliseconds };
    state.buckets.set(key, bucket);
  }

  if (state.buckets.size > 5000) {
    for (const [storedKey, storedBucket] of state.buckets) {
      if (storedBucket.resetAt <= now) state.buckets.delete(storedKey);
    }
    while (state.buckets.size > 5000) {
      const oldestKey = state.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      state.buckets.delete(oldestKey);
    }
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

export function getClientAddress(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 100);
  const forwardedFor = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwardedFor || "unknown").slice(0, 100);
}
````

### `src/lib/deterministic-verifier.ts`

````ts
import type { ContractReport } from "@/lib/gemini";

export interface VerificationFinding {
  code:
    | "UNVERIFIED_QUOTE"
    | "PARTY_NOT_FOUND"
    | "DATE_NOT_FOUND"
    | "CURRENCY_AMOUNT_NOT_FOUND"
    | "NOTICE_PERIOD_NOT_FOUND";
  field: string;
  message: string;
  claimedValue?: string;
}

export interface DeterministicVerificationResult {
  report: ContractReport;
  findings: VerificationFinding[];
  verifiedQuoteCount: number;
  unverifiedQuoteCount: number;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u00a0\u2007\u202f]/g, " ")
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/[\u00ad]/g, "")
    .toLocaleLowerCase("en")
    .replace(/\s+/g, " ")
    .trim();
}

function isUnavailable(value: string): boolean {
  const normalized = value.trim().toLocaleLowerCase("en");
  const markers = ["not stated", "not specified", "unknown", "n/a", "none identified", "not available"];
  return markers.some(
    (marker) =>
      normalized === marker ||
      normalized.startsWith(`${marker} `) ||
      normalized.startsWith(`${marker}.`),
  );
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function dateToken(yearValue: string, monthValue: number, dayValue: number): string | null {
  const year = Number(yearValue);
  const month = monthValue;
  const day = dayValue;
  if (!Number.isInteger(year) || year < 1000 || year > 9999) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

function extractDateCandidates(text: string): Set<string> {
  const candidates = new Set<string>();

  for (const match of text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const token = dateToken(match[1], Number(match[2]), Number(match[3]));
    if (token) candidates.add(token);
  }

  for (const match of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g)) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = match[3];
    const dayFirst = dateToken(year, second, first);
    if (dayFirst) candidates.add(dayFirst);
    if (first <= 12 && second <= 12) {
      const monthFirst = dateToken(year, first, second);
      if (monthFirst) candidates.add(monthFirst);
    }
  }

  const monthNames = Object.keys(MONTHS).join("|");
  const dayMonthYear = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})\\.?\\s*,?\\s+(\\d{4})\\b`,
    "gi",
  );
  for (const match of text.matchAll(dayMonthYear)) {
    const token = dateToken(match[3], MONTHS[match[2].toLowerCase()], Number(match[1]));
    if (token) candidates.add(token);
  }

  const monthDayYear = new RegExp(
    `\\b(${monthNames})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s+(\\d{4})\\b`,
    "gi",
  );
  for (const match of text.matchAll(monthDayYear)) {
    const token = dateToken(match[3], MONTHS[match[1].toLowerCase()], Number(match[2]));
    if (token) candidates.add(token);
  }

  return candidates;
}

const CURRENCY_SOURCE = String.raw`(?:NGN|NGR|USD|GBP|EUR|US\$|Naira(?:\s+only)?|₦|£|€|\$)`;
const NUMBER_SOURCE = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;

function canonicalCurrency(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (["ngn", "ngr", "₦", "naira", "naira only"].includes(normalized)) return "NGN";
  if (["usd", "us$", "$"].includes(normalized)) return "USD";
  if (["gbp", "£"].includes(normalized)) return "GBP";
  if (["eur", "€"].includes(normalized)) return "EUR";
  return normalized.toUpperCase();
}

function canonicalAmount(value: string): string {
  let amount = value.replace(/[(),\s]/g, "").replace(/^\+/, "");
  const negative = amount.startsWith("-");
  if (negative) amount = amount.slice(1);
  const [integerPart = "0", decimalPart = ""] = amount.split(".");
  const integer = integerPart.replace(/^0+(?=\d)/, "") || "0";
  const decimal = decimalPart.replace(/0+$/, "");
  const normalized = decimal ? `${integer}.${decimal}` : integer;
  return negative && normalized !== "0" ? `-${normalized}` : normalized;
}

function extractCurrencyAmounts(text: string): Set<string> {
  const amounts = new Set<string>();
  const prefixPattern = new RegExp(
    `(?<![A-Za-z])(${CURRENCY_SOURCE})(?![A-Za-z])\\s*[:=]?\\s*(${NUMBER_SOURCE})`,
    "gi",
  );
  for (const match of text.matchAll(prefixPattern)) {
    amounts.add(`${canonicalCurrency(match[1])}:${canonicalAmount(match[2])}`);
  }

  const suffixPattern = new RegExp(
    `(${NUMBER_SOURCE})\\s*(${CURRENCY_SOURCE})(?![A-Za-z])`,
    "gi",
  );
  for (const match of text.matchAll(suffixPattern)) {
    amounts.add(`${canonicalCurrency(match[2])}:${canonicalAmount(match[1])}`);
  }
  return amounts;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  "forty-five": 45,
  sixty: 60,
  ninety: 90,
};

function durationNumber(value: string): number | null {
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;
  return NUMBER_WORDS[value.toLowerCase()] ?? null;
}

function extractDurations(text: string): Set<string> {
  const durations = new Set<string>();
  const pattern =
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty-five|forty|sixty|ninety)\s*[- ]?\s*(?:business\s+|calendar\s+)?(days?|weeks?|months?|years?)\b/gi;

  for (const match of text.matchAll(pattern)) {
    const amount = durationNumber(match[1]);
    if (amount === null) continue;
    const unit = match[2].toLowerCase().replace(/s$/, "");
    durations.add(`${amount}:${unit}`);
  }
  return durations;
}

function extractNoticeDurations(text: string): Set<string> {
  const durations = new Set<string>();
  const keywordPattern =
    /notice|termination|terminate|quit|vacate|recover(?:ing)?\s+premises|evict|renewal|cancell?ation/gi;
  const windows: string[] = [];

  for (const match of text.matchAll(keywordPattern)) {
    if (match.index === undefined) continue;
    const start = Math.max(0, match.index - 140);
    const end = Math.min(text.length, match.index + match[0].length + 220);
    windows.push(text.slice(start, end));
  }

  for (const window of windows) {
    for (const duration of extractDurations(window)) durations.add(duration);
  }
  return durations;
}

function addFinding(
  findings: VerificationFinding[],
  finding: VerificationFinding,
): void {
  findings.push(finding);
}

function textForSourcePage(sourceText: string, targetPage: number): string | null {
  const pageLines = new Map<number, string[]>();
  let activePage: number | null = null;
  let hasMarkers = false;
  const markerPattern = /^\s*(?:\[\s*PAGE\s+(\d+)\s*\]|[-=]{2,}\s*PAGE\s+(\d+)\s*[-=]{2,})\s*$/i;

  for (const line of sourceText.split(/\r?\n/)) {
    const marker = line.match(markerPattern);
    if (marker) {
      hasMarkers = true;
      activePage = Number(marker[1] ?? marker[2]);
      if (!pageLines.has(activePage)) pageLines.set(activePage, []);
      continue;
    }
    if (activePage !== null) pageLines.get(activePage)?.push(line);
  }

  if (!hasMarkers) return null;
  return pageLines.get(targetPage)?.join("\n") ?? "";
}

/**
 * Cross-check model-produced citations and factual metadata against the original extracted text.
 * The caller should restore locally held PII placeholders in the report before this verification
 * so a source quote containing masked values can still be matched against the original document.
 */
export function verifyReportAgainstSource(
  report: ContractReport,
  sourceText: string,
): DeterministicVerificationResult {
  if (!sourceText.trim()) {
    throw new Error("Source text is required for deterministic report verification.");
  }

  const findings: VerificationFinding[] = [];
  const normalizedSource = normalizeForMatch(sourceText);
  let verifiedQuoteCount = 0;
  let unverifiedQuoteCount = 0;

  const clauseRiskMap = report.clauseRiskMap.map((clause) => {
    const quote = clause.exactQuote.trim();
    const citedPageText = textForSourcePage(sourceText, clause.page);
    const normalizedCitedPage = citedPageText === null ? normalizedSource : normalizeForMatch(citedPageText);
    const verifiedInSource = Boolean(
      quote && normalizedCitedPage.includes(normalizeForMatch(quote)),
    );

    if (verifiedInSource) {
      verifiedQuoteCount += 1;
    } else {
      unverifiedQuoteCount += 1;
      addFinding(findings, {
        code: "UNVERIFIED_QUOTE",
        field: `clauseRiskMap.${clause.id}.exactQuote`,
        claimedValue: quote || undefined,
        message: quote
          ? `The quoted text for “${clause.clauseTitle}” could not be verified in the extracted contract. Review the source before relying on this finding.`
          : `No verbatim source quote was supplied for “${clause.clauseTitle}”. Review the source before relying on this finding.`,
      });
    }

    return { ...clause, verifiedInSource };
  });

  for (const party of report.coreMetadata.parties) {
    const candidate = party.trim();
    if (isUnavailable(candidate)) continue;
    const withoutRoleNote = candidate.replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (withoutRoleNote && !normalizedSource.includes(normalizeForMatch(withoutRoleNote))) {
      addFinding(findings, {
        code: "PARTY_NOT_FOUND",
        field: "coreMetadata.parties",
        claimedValue: candidate,
        message: `The reported party name “${candidate}” was not found as a matching text span in the extracted contract.`,
      });
    }
  }

  const sourceDates = extractDateCandidates(sourceText);
  for (const [field, value] of [
    ["coreMetadata.effectiveDate", report.coreMetadata.effectiveDate],
    ["coreMetadata.renewalOrExpiryDate", report.coreMetadata.renewalOrExpiryDate],
  ] as const) {
    if (isUnavailable(value)) continue;
    const claimedDates = extractDateCandidates(value);
    if (
      claimedDates.size > 0 &&
      !Array.from(claimedDates).some((candidate) => sourceDates.has(candidate))
    ) {
      addFinding(findings, {
        code: "DATE_NOT_FOUND",
        field,
        claimedValue: value,
        message: `The date reported as “${value}” could not be matched to a date in the extracted contract.`,
      });
    }
  }

  const sourceAmounts = extractCurrencyAmounts(sourceText);
  for (const [field, value] of [
    ["coreMetadata.paymentTerms", report.coreMetadata.paymentTerms],
    ["coreMetadata.liabilityCap", report.coreMetadata.liabilityCap],
  ] as const) {
    if (isUnavailable(value)) continue;
    const claimedAmounts = extractCurrencyAmounts(value);
    for (const amount of claimedAmounts) {
      if (!sourceAmounts.has(amount)) {
        addFinding(findings, {
          code: "CURRENCY_AMOUNT_NOT_FOUND",
          field,
          claimedValue: value,
          message: `A currency amount reported in “${field}” could not be matched to the extracted contract text.`,
        });
        break;
      }
    }
  }

  const terminationNotice = report.coreMetadata.terminationNotice;
  if (!isUnavailable(terminationNotice)) {
    const claimedDurations = extractDurations(terminationNotice);
    const sourceNoticeDurations = extractNoticeDurations(sourceText);
    for (const duration of claimedDurations) {
      if (!sourceNoticeDurations.has(duration)) {
        addFinding(findings, {
          code: "NOTICE_PERIOD_NOT_FOUND",
          field: "coreMetadata.terminationNotice",
          claimedValue: terminationNotice,
          message: `A notice period reported as “${terminationNotice}” could not be matched to a notice-related duration in the extracted contract text.`,
        });
        break;
      }
    }
  }

  const newWarnings = findings.map((finding) => finding.message);
  const consistencyWarnings = Array.from(
    new Set([...report.consistencyWarnings, ...newWarnings]),
  );

  const verifiedReport: ContractReport = {
    ...report,
    clauseRiskMap,
    consistencyWarnings,
  };

  return {
    report: verifiedReport,
    findings,
    verifiedQuoteCount,
    unverifiedQuoteCount,
  };
}

/** Alias with an explicit name for API-route call sites. */
export const runDeterministicVerification = verifyReportAgainstSource;
````

### `src/models/User.ts`

````ts
import mongoose, { Schema, type Model } from "mongoose";

export const USER_PLAN_LIMITS = {
  free: -1,
  guest: 1,
  basic: 5,
  pro: 50,
  lifetime: 10,
} as const;

export type UserPlan = keyof typeof USER_PLAN_LIMITS;

export interface UserRecord {
  name?: string | null;
  email?: string | null;
  emailVerified?: Date | null;
  image?: string | null;
  passwordHash?: string | null;
  plan: UserPlan;
  /** -1 means no monthly count limit; the free per-document page cap still applies. */
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt?: Date | null;
  planExpiresAt?: Date | null;
  contractVaultEnabled: boolean;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackPlanCode?: string | null;
  lastPaystackReference?: string | null;
  paystackLastPaidAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const UserSchema = new Schema<UserRecord>(
  {
    name: { type: String, trim: true, default: null },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: undefined,
    },
    emailVerified: { type: Date, default: null },
    image: { type: String, trim: true, default: null },
    passwordHash: { type: String, select: false, default: null },
    plan: {
      type: String,
      enum: Object.keys(USER_PLAN_LIMITS),
      default: "free",
      required: true,
    },
    scanQuota: { type: Number, default: USER_PLAN_LIMITS.free, min: -1, required: true },
    scansUsed: { type: Number, default: 0, min: 0, required: true },
    quotaResetsAt: { type: Date, default: null },
    planExpiresAt: { type: Date, default: null },
    contractVaultEnabled: { type: Boolean, default: false, required: true },
    paystackCustomerCode: { type: String, trim: true, default: null },
    paystackSubscriptionCode: { type: String, trim: true, default: null },
    paystackPlanCode: { type: String, trim: true, default: null },
    lastPaystackReference: { type: String, trim: true, default: null },
    paystackLastPaidAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    minimize: false,
    versionKey: false,
  },
);

UserSchema.index({ email: 1 }, { unique: true, sparse: true, name: "user_email_unique" });
UserSchema.index({ paystackCustomerCode: 1 }, { sparse: true, name: "user_paystack_customer" });
UserSchema.index({ paystackSubscriptionCode: 1 }, { sparse: true, name: "user_paystack_subscription" });

const User =
  (mongoose.models.User as Model<UserRecord> | undefined) ??
  mongoose.model<UserRecord>("User", UserSchema);

export default User;
````

### `src/models/EmailVerificationToken.ts`

````ts
import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface EmailVerificationTokenRecord {
  tokenHash: string;
  userId: Types.ObjectId;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const EmailVerificationTokenSchema = new Schema<EmailVerificationTokenRecord>(
  {
    tokenHash: { type: String, required: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

EmailVerificationTokenSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "email_verification_token_hash_unique" },
);
EmailVerificationTokenSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "email_verification_token_ttl" },
);

const EmailVerificationToken =
  (mongoose.models.EmailVerificationToken as Model<EmailVerificationTokenRecord> | undefined) ??
  mongoose.model<EmailVerificationTokenRecord>("EmailVerificationToken", EmailVerificationTokenSchema);

export default EmailVerificationToken;
````

### `src/models/PaymentIntent.ts`

````ts
import mongoose, { Schema, type Model, type Types } from "mongoose";

export type PaymentIntentStatus = "pending" | "paid" | "consumed";

export interface PaymentIntentRecord {
  reference: string;
  email: string;
  tier: "guest_scan";
  amount: number;
  currency: "NGN";
  status: PaymentIntentStatus;
  userId?: Types.ObjectId | null;
  consumedAt?: Date | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const PaymentIntentSchema = new Schema<PaymentIntentRecord>(
  {
    reference: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    tier: { type: String, enum: ["guest_scan"], required: true, default: "guest_scan" },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ["NGN"], required: true, default: "NGN" },
    status: {
      type: String,
      enum: ["pending", "paid", "consumed"],
      required: true,
      default: "pending",
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    consumedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

PaymentIntentSchema.index({ reference: 1 }, { unique: true, name: "payment_intent_reference_unique" });
PaymentIntentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "payment_intent_ttl" });

const PaymentIntent =
  (mongoose.models.PaymentIntent as Model<PaymentIntentRecord> | undefined) ??
  mongoose.model<PaymentIntentRecord>("PaymentIntent", PaymentIntentSchema);

export default PaymentIntent;
````

### `src/models/PaystackEvent.ts`

````ts
import mongoose, { Schema, type Model } from "mongoose";

export type PaystackEventStatus = "received" | "processing" | "processed" | "failed";

export interface PaystackEventRecord {
  eventKey: string;
  eventName: string;
  reference?: string | null;
  status: PaystackEventStatus;
  leaseUntil?: Date | null;
  processedAt?: Date | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const PaystackEventSchema = new Schema<PaystackEventRecord>(
  {
    eventKey: { type: String, required: true, trim: true },
    eventName: { type: String, required: true, trim: true },
    reference: { type: String, trim: true, default: null },
    status: {
      type: String,
      enum: ["received", "processing", "processed", "failed"],
      default: "received",
      required: true,
    },
    leaseUntil: { type: Date, default: null },
    processedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

PaystackEventSchema.index({ eventKey: 1 }, { unique: true, name: "paystack_event_key_unique" });
PaystackEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "paystack_event_ttl" });

const PaystackEvent =
  (mongoose.models.PaystackEvent as Model<PaystackEventRecord> | undefined) ??
  mongoose.model<PaystackEventRecord>("PaystackEvent", PaystackEventSchema);

export default PaystackEvent;
````

## Verification results

- `npm run typecheck` — passed.
- `npm run lint` — passed.
- `npm run build` — passed; all eight API routes compile as dynamic handlers.
- `npm audit` — found 0 vulnerabilities; `npm ls nodemailer --depth=0` is empty.
- Helper smoke tests passed for PDF partial-page extraction, DOCX text extraction, PII namespace/restoration, page-specific quote verification, and signed document-session/tamper checks.
- Live MongoDB, Resend, AI, Google OAuth, and Paystack integration still requires the operator’s sandbox credentials.
