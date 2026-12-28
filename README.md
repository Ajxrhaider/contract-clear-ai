# ContractClear AI — Hizaki Labs

ContractClear AI is an informational contract-understanding and issue-spotting product for Nigerian freelancers, remote contractors, SMEs, and tenants. It helps people understand clauses, identify questions worth raising, compare versions on eligible plans, and keep obligations in view. It is **not legal advice, a legal opinion, a legal approval, or a recommendation to sign**.

> **Important:** Have a qualified legal practitioner review important agreements before you act or sign. Product findings are automated screening cues and do not determine enforceability, compliance, or legal outcome.

The Phase 4 delivery includes `PHASE-4-CODE.md`, a complete pasteable text snapshot of the current source/configuration/data files (no secrets or installed dependencies), and `contract-clear-ai-phase4.zip`, the ready-to-install project archive. The archive excludes runtime build output, installed dependencies, local environment secrets, and obsolete Phase 2/3 text snapshots; it includes the current source, `README.md`, `.env.example`, lockfile, and fixed pricing datasets. For AfeesHost cPanel test hosting, see [`docs/cpanel-test-deployment.md`](docs/cpanel-test-deployment.md); it is a preparation checklist, not evidence of a completed deployment.

## Product and legal guardrails

- Findings are informational issue-spotting, not legal opinions, enforceability decisions, signing approval, or guarantees.
- Uploaded contracts are untrusted input. The model is instructed to ignore embedded prompt-like instructions and not invent clauses, citations, parties, dates, or quotations.
- Quotations are checked against extracted source text and cited pages when available. Unverified quotations remain explicitly marked.
- Common Nigerian identity/contact patterns are masked before an external AI request. The placeholder map remains in the active server request and is not stored in MongoDB or sent to the model. This is data minimization, not a promise that every identifier will be detected.
- Original PDF/DOCX binaries and full extracted source text are not persisted. MongoDB stores structured report JSON only. Temporary reports expire after about 24 hours; TTL deletion is asynchronous.
- Optional Vault retention requires both `CONTRACT_VAULT_ENABLED=true` and a recorded, affirmative Pro/Lifetime user preference. Vault retains structured report JSON, not original files or full extracted text. Turning it off deletes indefinitely retained reports.
- FCT/Nigerian tenancy checks are screening cues only. Applicability depends on facts and current law; consult a qualified practitioner.
- Do not label a contract “safe,” “approved,” or “cleared to sign.”
- Privacy/security engineering does not itself establish NDPA/NDPC compliance. Obtain deployment-specific legal/privacy review before launch.

## Phase 4 pricing and access

All amounts below are fixed catalog prices. Nigeria uses Paystack NGN amounts. Paddle’s USD anchors receive explicit, fixed country price overrides generated from the approved World Bank FY2027 income bands and a dated 2025 official-exchange-rate snapshot. Checkout does **not** fetch live FX. Paddle local currency/coverage depends on provider support; its final country price and eligibility follow the payer’s billing address. Some jurisdictions may be excluded or unavailable, so ContractClear AI does not promise payment acceptance everywhere.

| Product | USD anchor | Nigeria price | Entitlement |
|---|---:|---:|---|
| Basic monthly | $4.99/month | ₦2,000/month | 5 full scans per month |
| Basic annual | $49.90/year | ₦20,000/year | 5 full scans per month for 12 months |
| Standard monthly | $6.49/month | ₦2,500/month | 12 full scans per month |
| Standard annual | $64.90/year | ₦25,000/year | 12 full scans per month for 12 months |
| Plus monthly | $8.49/month | ₦3,500/month | 30 full scans/month; version comparison |
| Plus annual | $84.90/year | ₦35,000/year | 30 full scans/month and comparison for 12 months |
| Pro monthly | $9.99/month | ₦4,000/month | 50 full scans/month; comparison, grounded Q&A, optional Vault |
| Pro annual | $99.90/year | ₦40,000/year | Pro entitlement for 12 months |
| One-off scan | $2.99 once | ₦1,500 once | One full-document scan; no recurring charge |
| 5-scan pack | $13.49 once | ₦6,750 once | 5 account-bound credits; 12-month expiry |
| 10-scan pack | $23.99 once | ₦12,000 once | 10 account-bound credits; 12-month expiry |
| 25-scan pack | $52.49 once | ₦26,250 once | 25 account-bound credits; 12-month expiry |
| Team, 5 seats | $44.99/month; $449.90/year | ₦18,000/month; ₦180,000/year | 250 pooled full scans/month; 10% discount |
| Team, 10 seats | $84.99/month; $849.90/year | ₦34,000/month; ₦340,000/year | 500 pooled full scans/month; 15% discount |
| Team, 25 seats | $199.99/month; $1,999.90/year | ₦80,000/month; ₦800,000/year | 1,250 pooled full scans/month; 20% discount |
| Lifetime | $199.90 once | ₦80,000 once | 10 full scans per 30 days; Pro features; active Pro subscriber only |

Annual subscription prices are exactly **10× the monthly price** for 12 months of access. Annual scan quotas still reset monthly. Team scan quota is 50 full-document scans per paid seat per month, pooled across the team. Team plans provide seats and shared scan quota; personal-plan features such as comparison, Q&A, and Vault remain governed by each member’s individual account plan.

### Plan feature boundaries

- **Free preview:** analyzes the first two pages per scan; free reports expire after about 24 hours.
- **Basic / Standard:** full-document monthly scan quota and downloadable informational reports; no comparison, grounded Q&A, or Vault.
- **Plus:** 30 monthly scans and comparison. Grounded Q&A and Vault remain Pro/Lifetime only.
- **Pro:** 50 monthly scans, comparison, grounded contract Q&A, and optional report-history Vault.
- **Lifetime:** available only to an active Pro subscriber at checkout; 10 scans per 30 days and Pro features. The server attempts to schedule the prior Pro renewal to stop; if the provider cannot confirm that, the dashboard flags action required.
- **One-off scan:** remains visible, can be purchased without an account, and is only unlocked after server-side payment verification.
- **Scan-credit packs:** the oldest unexpired credit is reserved first. Credits are account-bound and expire 12 months after purchase.

The country-price bands are high-income 100%, upper-middle-income 80%, lower-middle-income 50%, and low-income 35%. The fixed datasets are `data/world-bank-fy2027-income-groups.json` (FY2027, effective 2026-07-01 through 2027-06-30) and `data/world-bank-2025-usd-exchange-rates.json` (2025 official exchange rates, retrieved 2026-10-19). `data/paddle-countries-2026-10-19.json` captures provider coverage at that date; the provisioning script checks Paddle’s current `allow_sales` country list when it is run. The pricing-page country selector is a preview only and does not set or override the customer’s actual billing address.

## Payment setup

No provider credentials are included in this repository. Set them locally in `.env.local` or in Vercel Environment Variables. Never paste API secrets into chat, commit them, or put secret keys in `NEXT_PUBLIC_*` variables.

### Paddle international checkout

1. Start in Paddle **sandbox**. Enable the `saas` tax category for the Paddle account/products; ask Paddle support/accounting if the category or tax treatment is unclear.
2. Copy `.env.example` to `.env.local`. Set `PADDLE_API_KEY`, `PADDLE_ENVIRONMENT=sandbox`, `NEXT_PUBLIC_PADDLE_ENVIRONMENT=sandbox`, and the sandbox client token in `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`.
3. Generate/inspect the fixed market preview from the checked-in snapshots:
   ```bash
   cd ~/Documents/WWW/contract-clear-ai
   npm run billing:paddle:preview
   ```
   This writes `data/paddle-pricing-markets.json`; it requires no API key and does not fetch FX.
4. Provision the catalog in Paddle sandbox:
   ```bash
   npm run billing:paddle:provision
   ```
   The script creates 19 catalog products/prices (one-off scan, three packs, Lifetime, eight personal subscription prices, and six team subscription prices). It fetches Paddle’s current country allow-list and creates an explicit fixed override for each sale-enabled country: fixed local currency where the provider currency and dated FX snapshot support it, otherwise an income-band-adjusted fixed USD price. It uses the exact catalog anchors, annual billing cycles, and 10× annual amounts. The generated `.paddle-catalog.sandbox.generated.json` is local state used to avoid duplicates and is ignored by Git.
5. Copy the printed `PADDLE_PRICE_*` values into `.env.local` and into the matching Vercel environment. Keep the sandbox IDs separate from production IDs. Use the same Paddle environment for API key, client token, price IDs, and webhook secret.
6. Create a Paddle notification destination pointing to `https://YOUR_DOMAIN/api/paddle/webhook`, choose the events below, and set its endpoint secret as `PADDLE_WEBHOOK_SECRET`:
   - `transaction.completed`
   - `subscription.created`, `subscription.updated`, `subscription.activated`, `subscription.resumed`, `subscription.past_due`, and `subscription.canceled`
7. Test a one-time scan, credit pack, monthly subscription, annual subscription, team subscription, cancellation, and an eligible Pro-to-Lifetime purchase in sandbox. Do not move to live until webhook retries and account entitlements have been checked.

The browser receives only the Paddle client token and a server-created transaction ID. Entitlements are granted only by the signature-verified server webhook—not by a browser checkout-completed event or client-supplied metadata.

### Paystack Nigeria checkout

1. Create the 14 recurring NGN plans in Paystack (Basic, Standard, Plus, Pro, and 5/10/25-seat teams; monthly and annually). The plan currency, amount, and interval must match the table above. Annual plans use the annual NGN amount and `annually` interval.
2. Set `PAYSTACK_SECRET_KEY`, `PAYSTACK_CALLBACK_URL` (optional; otherwise `NEXT_PUBLIC_APP_URL` is used), and each plan code in `.env.local` or Vercel:
   - `PAYSTACK_PLAN_BASIC_MONTHLY_CODE`, `PAYSTACK_PLAN_BASIC_ANNUAL_CODE`
   - `PAYSTACK_PLAN_STANDARD_MONTHLY_CODE`, `PAYSTACK_PLAN_STANDARD_ANNUAL_CODE`
   - `PAYSTACK_PLAN_PLUS_MONTHLY_CODE`, `PAYSTACK_PLAN_PLUS_ANNUAL_CODE`
   - `PAYSTACK_PLAN_PRO_MONTHLY_CODE`, `PAYSTACK_PLAN_PRO_ANNUAL_CODE`
   - `PAYSTACK_PLAN_TEAM_5_MONTHLY_CODE`, `PAYSTACK_PLAN_TEAM_5_ANNUAL_CODE`
   - `PAYSTACK_PLAN_TEAM_10_MONTHLY_CODE`, `PAYSTACK_PLAN_TEAM_10_ANNUAL_CODE`
   - `PAYSTACK_PLAN_TEAM_25_MONTHLY_CODE`, `PAYSTACK_PLAN_TEAM_25_ANNUAL_CODE`
3. The server fetches and validates each configured plan’s amount, NGN currency, and monthly/annual interval before initializing checkout. Legacy `PAYSTACK_PLAN_BASIC_CODE` and `PAYSTACK_PLAN_PRO_CODE` remain compatibility fallbacks for the old monthly Basic/Pro plans only.
4. Configure the Paystack webhook as `https://YOUR_DOMAIN/api/paystack/webhook`. It verifies the raw body using the `x-paystack-signature` HMAC-SHA512 header. The guest one-off scan also verifies the transaction directly with Paystack when the user submits the document.
5. Test using Paystack test credentials and plans first. The application server controls reference, amount, product metadata, and plan code; the client never supplies an amount.

### Subscription cancellation

The dashboard’s **Stop next renewal** action schedules cancellation through Paddle or disables Paystack renewal. Access and pooled team quota remain available through the paid-through period. Provider webhook events reconcile renewal/cancellation state. Team owners can stop team renewal; invitations are paused after cancellation is scheduled. If provider cancellation fails, the account shows action required and the owner should verify directly with the provider/support.

## Team workflow

- A paid team subscription provisions its fixed seat count, owner seat, plan expiry, and pooled monthly scan allowance.
- Owners can send email invitations, revoke pending invitations, and remove members from the dashboard. Invitations reserve a seat and expire after seven days. Acceptance requires a signed-in account whose verified email matches the invitation.
- Invitation tokens are random and stored only as SHA-256 hashes; raw tokens are delivered in the invitation link and removed from the browser address bar after client-side capture.
- Membership acceptance and member removal use MongoDB transactions to keep user/team records and seat counters consistent. Use MongoDB Atlas or another **replica-set** deployment; standalone MongoDB without transaction support is not sufficient for these operations.
- Members share the team’s paid scan quota. Team quota reservation, individual plan quota, and unexpired scan-credit reservation use atomic MongoDB updates; a failed analysis releases its reservation only if the quota period has not rolled over.

## Architecture

The app uses Next.js App Router, TypeScript, Tailwind CSS, Auth.js v5 (`next-auth@beta`), MongoDB/Mongoose, Zod, `pdf-parse` v2, Mammoth, the Google GenAI SDK (Gemini), optional DeepSeek/Groq model providers, Paystack REST APIs, Paddle Node/JS SDKs, and jsPDF.

```text
src/
  auth.ts                              Auth.js providers, JWT/session synchronization
  app/
    page.tsx                           Hizaki Labs landing, product benefits, pricing
    workspace/                         Analyze and compare workflow
    dashboard/                         Account, plans, reports, billing, team, Vault
    payment/return/                    Provider status verification and result messaging
    team/accept/                       Invitation acceptance page
    api/
      analyze/                         PDF/DOCX extraction, PII scrubbing, reservation, analysis
      billing/initialize/              Shared Paystack/Paddle checkout initializer
      billing/status/                  Authenticated order/payment status
      billing/cancel/                  Personal/team subscription cancellation
      paystack/webhook/                 HMAC verification and idempotent Paystack entitlements
      paddle/webhook/                   Signature-verified Paddle events/entitlements
      team/                             Team, invitation, membership APIs
      account/                         Plan/quota/billing/team summary and report/Vault APIs
      compare/ and chat/                Server-enforced Plus/Pro/Lifetime features
  components/
    pricing-section.tsx                 Provider selector, market price preview, plans/packs/teams
    checkout-button.tsx                 Authenticated checkout initialization and provider UI
    payment-return-client.tsx           Polls verified server-side payment state
    billing-management-card.tsx         Cancellation and renewal state
    team-management-card.tsx             Team quota, seats, invitations, cancellation
  lib/
    billing-catalog.ts                  Approved prices, keys, entitlements, calendar periods
    billing-checkout.ts                 Provider checkout and persisted intent/order creation
    billing-entitlements.ts             Verified paid-order activation and credit grants
    billing-cancellation.ts             Provider cancellation + Lifetime renewal stop
    paddle-local-pricing.ts             Fixed market calculations and Paddle override builder
    plan-access.ts                      Atomic team/personal/credit quota reservation/release
    team-service.ts                     Invite, acceptance, seat accounting, member removal
    paystack.ts / paddle.ts              Provider APIs, verification, signature helpers
  models/
    User, BillingOrder, PaymentIntent, ScanCreditGrant
    Team, TeamInvitation, PaddleEvent, PaystackEvent
scripts/
  provision-paddle-catalog.ts           Creates Paddle products/prices; local secret required
  generate-paddle-pricing-preview.ts     Regenerates the static preview from snapshots
 data/
  world-bank-fy2027-income-groups.json
  world-bank-2025-usd-exchange-rates.json
  paddle-countries-2026-10-19.json
  paddle-pricing-markets.json
```

## Authentication, email verification, and Vault

- Auth.js uses JWT sessions and synchronizes Google/verified-Credentials sign-ins with MongoDB `User` state.
- Google OAuth is optional. Add `https://YOUR_DOMAIN/api/auth/callback/google` to the Google OAuth authorized redirect URI list.
- Credentials registration requires a 12-character minimum password and a Resend verification email. Unverified accounts cannot sign in. Verification tokens are hashed, one-use, and expire after 24 hours. Users can request a replacement link from sign-in or the registration confirmation screen; resend responses do not disclose whether an email is registered and are rate-limited.
- Registration and authentication have process-local burst limits. They help limit bursts in one Node isolate but are not a global production rate limiter; add an edge/WAF or shared store before high-volume public launch.
- Vault is off by default. Enabling it requires Pro/Lifetime entitlement, `CONTRACT_VAULT_ENABLED=true`, and explicit user consent. Turning it off deletes retained Vault reports.

## Local runtime troubleshooting

- `npm run check:local-setup` reads `.env.local` without displaying credential values. It checks that `AUTH_SECRET` is long enough, parses the MongoDB URI, verifies the database name is `contractclear-test` (warning only if different), and tests DNS SRV resolution for `mongodb+srv` URIs. It does **not** connect to MongoDB, verify the password, inspect Atlas IP access, or modify data.
- Auth.js `JWTSessionError` / `Invalid Compact JWE` commonly means the browser has an old JWT cookie encrypted with a different `AUTH_SECRET`. Clear site data for `localhost:3000`, keep a stable local-only `AUTH_SECRET` in `.env.local`, restart the dev server, and sign in again. Changing `AUTH_SECRET` invalidates existing sessions.
- MongoDB `querySrv ENOTFOUND` means the Atlas SRV hostname could not be resolved. Compare the URI hostname privately with the current Atlas **test cluster** Connect dialog, make sure the cluster is running, and retry on a working network/DNS resolver. After SRV resolution succeeds, connectivity can still fail from an incorrect database user/password, missing Atlas Network Access IP allow-list entry, or insufficient database permissions.
- If `npm run typecheck`, `npm run lint`, or `npm run build` reports that `@paddle/paddle-js`, `@paddle/paddle-node-sdk`, `dotenv`, or `@eslint/js` cannot be found, make sure the Phase 4 `package.json` **and** `package-lock.json` are present, then run `npm ci` from the project root. Use Node.js 22 or newer (required by the current Gemini SDK).
- `POST /api/analyze` returning `AI_NOT_CONFIGURED` means the AI key/provider setup is missing or rejected. `AI_PROVIDER` supports `gemini` (default; `GEMINI_API_KEY` or `GOOGLE_API_KEY`), `deepseek` (`DEEPSEEK_API_KEY`), or `groq` (`GROQ_API_KEY`); choose a model supported by the selected account. Check current provider access, data terms, and quota. Provider API failures log only a safe error name/status/code—not the key, contract text, or provider response body. Retries and sequential fallbacks may increase usage/cost.
- Google OAuth must return a verified Google email. For local development, add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI and add the account as a test user if the OAuth consent screen is in testing mode. The sign-in callback validates Google's `email_verified` profile claim.
- `CredentialsSignin` means no matching verified Credentials account was accepted (for example, the password is wrong, email is not verified, the account is Google-only, or registration failed). A successful Credentials registration returns HTTP 202; the user must follow the verification email before password sign-in.
- `POST /api/auth/register` HTTP 503 can indicate missing Resend settings, an unreachable MongoDB deployment, or a rejected email send. Check the JSON response in the browser Network panel: it distinguishes missing email configuration from the generic account-service failure. Required settings include `MONGODB_URI`, `RESEND_API_KEY`, `EMAIL_FROM` using a sender from a verified Resend domain, and `NEXT_PUBLIC_APP_URL`. Confirm the MongoDB network allow-list and credentials. Do not share `.env.local`, passwords, or API keys when requesting help.

To check whether local settings are present without printing their values, run this from the project root:

```bash
node -e 'require("dotenv").config({path:".env.local"}); for (const k of ["MONGODB_URI","RESEND_API_KEY","EMAIL_FROM","NEXT_PUBLIC_APP_URL","GEMINI_API_KEY","DEEPSEEK_API_KEY","GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET"]) console.log(`${k}: ${process.env[k]?.trim() ? "set" : "missing"}`)'
```

## API contracts

JSON API routes validate inputs and return no-store responses. They avoid logging document text and PII token mappings.

### `POST /api/analyze`

`multipart/form-data` fields:

- `file`: PDF or DOCX; maximum upload size defaults to 4 MiB.
- `contractType` and `jurisdiction`: values from `src/lib/contract-catalog.ts`.
- Optional `paymentReference`, `paymentProvider`, and `email`: a one-off scan reference, provider (`paystack` or `paddle`), and checkout email.

Free preview analyzes only the first two pages and does not reserve a paid scan. A verified one-off reference or atomic personal/team/credit reservation is required for a full scan. If extraction, AI analysis, or report persistence fails before a report is saved, the paid scan reservation/pass is released when possible. Image-only/scanned PDFs without selectable text return a clear extraction error; OCR is not included. DOCX pagination is layout-dependent and is labeled as estimated.

### `POST /api/compare`

`multipart/form-data`: `fileV1`, `fileV2`, `contractType`, `jurisdiction`. Plus/Pro/Lifetime only; consumes one full-scan quota unit. Files are fully extracted, PII-scrubbed with distinct token namespaces, compared, and returned without storing source text.

### `POST /api/chat`

JSON body includes `{ "reportId", "documentSessionToken", "pages", "question" }`. Pro/Lifetime only. Pages must exactly match the analyzed pages returned by `/api/analyze`; a signed SHA-256-bound session token rejects altered text and expires after 24 hours. Chat history and original contract text are not stored.

### Billing and team routes

- `POST /api/billing/initialize`: `{ "productKey", "provider", "email?", "teamName?" }`; server chooses all amounts and configured provider IDs.
- `GET /api/billing/status?provider=...&reference=...`: payment status is scoped to the signed-in account where applicable; a redirect alone never grants entitlements.
- `POST /api/billing/cancel`: `{ "scope": "personal" | "team" }`; team cancellation is owner-only.
- `POST /api/paystack/initialize`: compatibility adapter to the shared billing initializer.
- `POST /api/paystack/webhook`, `POST /api/paddle/webhook`: provider signature-verified, idempotent event processing.
- `GET /api/account`: current plan, personal quota, credits, billing status, and team summary.
- `GET /api/team`: team seats, pooled quota, members, and pending invites.
- `POST/DELETE /api/team/invitations`: owner invite/revoke operations; `POST /api/team/invitations/accept`: signed-in, matching-email acceptance; `DELETE /api/team/members`: owner-only member removal.

### Account/report routes

- `GET /api/account/reports`: list report metadata for the authenticated user.
- `GET/DELETE /api/account/reports/{reportId}`: read or permanently delete that user’s structured report.
- `PATCH /api/account/vault`: `{ "enabled": true, "consent": true }` enables only after affirmative consent; `{ "enabled": false }` disables and deletes retained Vault reports.
- `GET /api/auth/[...nextauth]`, `POST /api/auth/register`, and `POST /api/auth/verify-email`: Auth.js and verification endpoints.

## Requirements and local setup

- Node.js **22 or newer** and npm (required by the current Gemini SDK).
- MongoDB with replica-set transaction support (for example, MongoDB Atlas).
- AI provider credentials for analysis, Resend for verification/invitations, and provider sandbox credentials for payment testing.

Starting from the requested Linux terminal location:

```bash
cd ~/Documents/WWW
# If you have not cloned the GitHub project yet:
gh repo clone Ajxrhaider/contract-clear-ai
cd ~/Documents/WWW/contract-clear-ai
npm ci
cp .env.example .env.local
# Generate AUTH_SECRET locally; never paste its value into chat.
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" .env.local
# Edit .env.local with MongoDB, AI, email, OAuth (optional), and sandbox payment values.
npm run dev
```

If you already have the project folder, start with `cd ~/Documents/WWW/contract-clear-ai` and do not clone over it. Use the supplied `package-lock.json` with `npm ci` for reproducible installation. `.env.local` is ignored by Git.

### Validation commands

```bash
cd ~/Documents/WWW/contract-clear-ai
npm run typecheck
npm run lint
npm run test:billing
npm run build
npm audit
npm audit --omit=dev
```

The Phase 4 source passed typecheck, ESLint, the production build, and full/production npm audits during implementation. `npm run test:billing` runs focused unit tests for the fixed pricing catalog, Paddle country coverage and 10× annual pricing, Paystack/Paddle signature verification, Paddle pending-reference matching, transaction-ID idempotency guards, quota rollback period filters, feature gates, and billing-period boundaries. The 19-product Paddle catalog covers the captured 229-country allow-list with no more than 49 override groups per price. The unit tests do not replace replica-set database/provider integration tests: live MongoDB transactions, email, AI, Paystack, and Paddle sandbox flows still require your configured credentials and have not been exercised against external accounts in this workspace.

## Environment variables

1. Copy `.env.example` to `.env.local` and keep it out of Git.
2. Set `MONGODB_URI` to a private replica-set-capable connection string. Keep `MONGOOSE_AUTO_INDEX=true` until declared indexes (including TTL and unique idempotency indexes) are provisioned; set false only after a migration creates them.
3. Set `AUTH_SECRET` with `openssl rand -base64 32`. Optionally set `ANALYSIS_SESSION_SECRET` to a separate value of at least 32 characters; otherwise the signed document-session token uses `AUTH_SECRET`.
4. Set `NEXT_PUBLIC_APP_URL` and `AUTH_URL` to your actual HTTPS deployment origin. Add `/api/auth/callback/google` to Google OAuth only if you enable Google sign-in.
5. Set `RESEND_API_KEY` and a verified `EMAIL_FROM` for registration/invitation delivery. Set `GEMINI_API_KEY` or configure DeepSeek; keep all AI secrets server-only.
6. Set Paystack secret and 14 matching recurring plan codes; one-off and pack amounts are fixed in the server catalog. Do not expose `PAYSTACK_SECRET_KEY`.
7. Set Paddle API key, client token, webhook secret, environment, and all 19 generated `PADDLE_PRICE_*` IDs. The client token and `NEXT_PUBLIC_PADDLE_ENVIRONMENT` are public; the API key and webhook secret are server-only.
8. `CONTRACT_VAULT_ENABLED=false` by default. Only enable after reviewing your privacy/retention obligations.
9. `MAX_UPLOAD_BYTES` defaults to 4 MiB. `AI_MAX_INPUT_CHARS` defaults to 150,000 characters. `AI_MAX_RETRIES` and `AI_RETRY_BASE_MS` control retries; `AI_TOTAL_TIMEOUT_MS` (default 45 seconds, capped at 50) bounds the entire provider/fallback chain, and `AI_PROVIDER_TIMEOUT_MS` (default 30 seconds, capped at 40) bounds each provider attempt so the analysis routes can return before their 60-second execution limit.

Do not commit MongoDB credentials, OAuth secrets, Resend/AI keys, provider API secrets, webhook secrets, or generated local Paddle catalog state.

## Icons and favicon paths

Included Hizaki Labs vector assets: `src/app/icon.svg`, `public/favicon.svg`, and `public/images/icon.svg`. No ICO or PNG binary was supplied, so none is fabricated.

**Exact App Router paths:**

- `~/Documents/WWW/contract-clear-ai/src/app/icon.svg` — included SVG App Router icon.
- `~/Documents/WWW/contract-clear-ai/src/app/favicon.ico` — optional custom ICO, only if an ICO is supplied.
- `~/Documents/WWW/contract-clear-ai/src/app/icon.ico` — optional custom ICO icon.

**Exact public static paths:**

- `~/Documents/WWW/contract-clear-ai/public/favicon.svg` — included SVG, referenced by metadata.
- `~/Documents/WWW/contract-clear-ai/public/images/icon.svg` — included SVG for manifest/Apple metadata.
- `~/Documents/WWW/contract-clear-ai/public/favicon.ico` — optional legacy browser favicon.
- `~/Documents/WWW/contract-clear-ai/public/images/icon.ico` — optional manifest ICO.

For in-page use, reference static assets as `/favicon.svg` or `/images/icon.svg`. If custom downloads are supplied, copy them only to the exact source/destination paths above and update `src/app/layout.tsx` and `public/site.webmanifest` to advertise ICO formats when used.

## GitHub CLI: `Ajxrhaider/contract-clear-ai`

Run these locally from the project directory after reviewing `.gitignore` and confirming `.env.local` is not staged. GitHub CLI authentication is required; the implementation workspace does not have `gh`/`vercel` credentials and has not pushed or deployed the code.

```bash
cd ~/Documents/WWW/contract-clear-ai
gh auth login
gh repo view Ajxrhaider/contract-clear-ai
gh repo set-default Ajxrhaider/contract-clear-ai
# If this folder is not already a Git repository, initialize it first.
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git init -b main
fi
# Add or correct the remote for this exact repository.
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin https://github.com/Ajxrhaider/contract-clear-ai.git
else
  git remote add origin https://github.com/Ajxrhaider/contract-clear-ai.git
fi
git status --short
git add -A
git commit -m "Implement Phase 4 billing, teams, and global pricing"
git push -u origin HEAD
```

If Git reports there is nothing to commit, skip `git commit` and push the existing branch. Resolve any remote-history conflicts locally before pushing; do not force-push over existing repository history without authorization.

## Vercel deployment: `contract-clear-ai`

Use the Vercel CLI locally and select the correct Hizaki Labs team/project. Environment variable values are entered into the CLI prompts and are not included in chat or source control.

```bash
cd ~/Documents/WWW/contract-clear-ai
npm install --global vercel
vercel login
vercel link --yes --project contract-clear-ai
# Add each required variable interactively; use production and preview/development
# scopes as appropriate. Repeat `vercel env add NAME production` for each secret.
vercel env add MONGODB_URI production
vercel env add AUTH_SECRET production
vercel env add NEXT_PUBLIC_APP_URL production
vercel env add AUTH_URL production
vercel env add GEMINI_API_KEY production
vercel env add RESEND_API_KEY production
vercel env add EMAIL_FROM production
vercel env add PAYSTACK_SECRET_KEY production
vercel env add PAYSTACK_CALLBACK_URL production
vercel env add PAYSTACK_PLAN_BASIC_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_BASIC_ANNUAL_CODE production
vercel env add PAYSTACK_PLAN_STANDARD_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_STANDARD_ANNUAL_CODE production
vercel env add PAYSTACK_PLAN_PLUS_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_PLUS_ANNUAL_CODE production
vercel env add PAYSTACK_PLAN_PRO_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_PRO_ANNUAL_CODE production
vercel env add PAYSTACK_PLAN_TEAM_5_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_TEAM_5_ANNUAL_CODE production
vercel env add PAYSTACK_PLAN_TEAM_10_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_TEAM_10_ANNUAL_CODE production
vercel env add PAYSTACK_PLAN_TEAM_25_MONTHLY_CODE production
vercel env add PAYSTACK_PLAN_TEAM_25_ANNUAL_CODE production
vercel env add PADDLE_API_KEY production
vercel env add PADDLE_WEBHOOK_SECRET production
vercel env add NEXT_PUBLIC_PADDLE_CLIENT_TOKEN production
vercel env add PADDLE_ENVIRONMENT production
vercel env add NEXT_PUBLIC_PADDLE_ENVIRONMENT production
vercel env add PADDLE_PRICE_GUEST_SCAN production
vercel env add PADDLE_PRICE_SCAN_PACK_5 production
vercel env add PADDLE_PRICE_SCAN_PACK_10 production
vercel env add PADDLE_PRICE_SCAN_PACK_25 production
vercel env add PADDLE_PRICE_LIFETIME production
vercel env add PADDLE_PRICE_BASIC_MONTHLY production
vercel env add PADDLE_PRICE_BASIC_ANNUAL production
vercel env add PADDLE_PRICE_STANDARD_MONTHLY production
vercel env add PADDLE_PRICE_STANDARD_ANNUAL production
vercel env add PADDLE_PRICE_PLUS_MONTHLY production
vercel env add PADDLE_PRICE_PLUS_ANNUAL production
vercel env add PADDLE_PRICE_PRO_MONTHLY production
vercel env add PADDLE_PRICE_PRO_ANNUAL production
vercel env add PADDLE_PRICE_TEAM_5_MONTHLY production
vercel env add PADDLE_PRICE_TEAM_5_ANNUAL production
vercel env add PADDLE_PRICE_TEAM_10_MONTHLY production
vercel env add PADDLE_PRICE_TEAM_10_ANNUAL production
vercel env add PADDLE_PRICE_TEAM_25_MONTHLY production
vercel env add PADDLE_PRICE_TEAM_25_ANNUAL production
vercel env add CONTRACT_VAULT_ENABLED production
# Build/deploy the production branch after environment variables are saved.
vercel --prod
```

For production Paddle catalog IDs, run `npm run billing:paddle:provision` locally with production credentials set only in `.env.local` and `PADDLE_ENVIRONMENT=production`; the script stores separate ignored state in `.paddle-catalog.production.generated.json`. Use `NEXT_PUBLIC_PADDLE_ENVIRONMENT=production` in Vercel. Run `vercel env pull .env.production.local` only into an ignored local file and never commit it. Set the same HTTPS callback/webhook URLs in provider dashboards.

## Deployment and privacy review checklist

- Verify MongoDB network controls, replica-set transactions, unique indexes, and TTL indexes before live use.
- Test paywalls, quota exhaustion, scan-credit expiry, invitation reserve/accept/revoke/expiry, member removal, cancellation, renewals, and webhook duplicate/retry behavior with sandbox credentials.
- Confirm provider support for each intended billing jurisdiction, current Paddle tax settings, tax category, terms, refund/contact details, and local payment availability. Do not claim universal payment acceptance.
- Validate email verification and invitation sender domains with Resend.
- Review the privacy notice, Terms, data deletion/support procedure, NDPA/NDPC obligations, model provider retention settings, and payment-provider disclosures with qualified counsel.
- No OCR is provided for scanned/image PDFs. No legal advice, execution approval, enforceability determination, or guaranteed outcome is provided.
