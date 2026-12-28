# cPanel test deployment runbook

**Status: preparation only.** No DNS was changed, no service was connected, no credentials were entered, no deployment was performed, and no production data or configuration was touched. Use synthetic contracts only until the privacy, provider, and deletion gates below are closed.

## What the repository needs

- **Framework/runtime:** Next.js App Router 16.5.3, React 19.3.1, TypeScript, Node.js `>=22.0.0`; the account's Node 22.24.0 satisfies the declared runtime floor.
- **Server:** dynamic Node.js application with Next.js route handlers. This is not a static export. `next start` is the normal server; `app.js` is prepared as the cPanel/Passenger startup entry and reads the assigned `PORT`.
- **Database:** MongoDB through Mongoose, with replica-set transaction support required by team membership and billing flows. Report TTL expiry depends on MongoDB indexes and is asynchronous.
- **Document processing:** PDF and DOCX text extraction runs in the Node process (`pdf-parse`, Mammoth). No OCR service is configured. Upload cap defaults to 4 MiB and AI text limit defaults to 150,000 characters. Files are not written to an upload directory.
- **External integrations:** Gemini (default) or optional DeepSeek/Groq for model requests; MongoDB for accounts/report metadata and structured report retention; Resend for verification/team mail; optional Google OAuth; optional Paystack and Paddle for payment. Do not enable a payment provider for this test unless sandbox credentials and test-only catalog objects are ready.

## cPanel application settings to verify

Set up a **separate application** for the test hostname. Do not point it at the production app root or database.

| cPanel setting | Test value / action |
|---|---|
| Node.js version | `22.24.0` |
| Application mode | Production |
| Application root | A private path such as `~/apps/contractclear-test` (not `public_html`); use the exact path cPanel/Git Version Control requires |
| Application URL | `contractclear-test.hizakilabs.com` at `/` only after the subdomain/TLS are confirmed by the account owner |
| Startup file | `app.js` (required for the cPanel-only Basic Auth gate; do not substitute `npm start`) |
| Test access gate | Set `CPANEL_TEST_USER` and `CPANEL_TEST_PASSWORD` in this app's environment; the startup server refuses to start without a valid pair and sends a 401 challenge before forwarding any URL to Next.js |
| TLS | Enable HTTPS and HTTP-to-HTTPS redirect at the host before sharing access; never send Basic Auth credentials over plain HTTP |
| Port | Let Passenger/cPanel assign `PORT`; do not hard-code or expose a port in DNS/firewall rules |
| Repository | Git Version Control clone of the approved test revision; keep `.env.local`, generated Paddle catalog files, uploads, and database dumps out of Git |
| Build/install | In the cPanel app's Node 22 environment: `npm ci`, then `npm run build` |
| Restart | Use cPanel's Node app restart action after installing/building or changing environment values |

`app.js` uses Next's Node handler, binds to `0.0.0.0`, validates Passenger's `PORT`, and requires `CPANEL_TEST_USER` plus a 24–256-byte `CPANEL_TEST_PASSWORD`. Its Basic Auth challenge protects every request before Next.js handles pages, assets, APIs, or webhook paths. This guard applies only when the cPanel app is launched through `app.js`; the normal `npm start` remains `next start --hostname 0.0.0.0` and does not enable the test gate. Test the actual cPanel startup path before relying on it; local startup testing does not certify AfeesHost's Passenger behavior. Ensure the host forces HTTPS before the challenge and never share the test credential over HTTP. An upstream IP allowlist remains recommended as a second layer.

**Before proceeding, ask AfeesHost support/account owner to confirm:** Passenger/Node.js Application Manager can run a Next.js 16 dynamic app using a custom startup file; `PORT` is set for the application and proxied from the mapped hostname; the app can run Node 22.24.0; outbound TLS connections to MongoDB and the selected providers are permitted; maximum request-body size exceeds 4 MiB plus multipart overhead for analysis and 8 MiB plus multipart overhead for comparison; request/Passenger timeout permits the intended AI request; persistent disk and memory/CPU limits are adequate for `npm ci`, `next build`, PDF/DOCX extraction, and a single Node worker. Also obtain the cPanel account's outbound IP for a narrow MongoDB allow-list. SSH details are not yet verified, so do not assume a terminal, Git deploy key, or shell command is available.

## Test-only environment inventory

Put settings in cPanel's **test application's environment-variable UI** if available. Otherwise use a private file outside the document root, owned by the app user with restrictive permissions, only if AfeesHost documents how Passenger loads it. Never store secrets in Git, the repository, `public_html`, build output, browser JavaScript, screenshots, tickets, or chat. The committed `.env.example` contains names and blank/example values only.

### Secrets — server-side only

| Variable | Purpose |
|---|---|
| `CPANEL_TEST_USER` | Username for the cPanel-only HTTP Basic Auth gate in `app.js`; use a unique test-only value |
| `CPANEL_TEST_PASSWORD` | Password for that gate; at least 24 UTF-8 bytes, unique to the test app, never reused or committed |
| `AUTH_SECRET` | Auth.js session signing secret; generate a unique test value (32+ random bytes); never reuse production |
| `ANALYSIS_SESSION_SECRET` | Optional separate HMAC key for signed document-session tokens; if blank the app uses `AUTH_SECRET` |
| `MONGODB_URI` | Test-only MongoDB connection string and database name; use a separate Atlas project/cluster or database user restricted to the test database |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | Gemini/Google GenAI key; `GEMINI_API_KEY` takes precedence |
| `DEEPSEEK_API_KEY` | Optional DeepSeek key; use only if selecting DeepSeek |
| `GROQ_API_KEY` | Optional Groq key; use only if selecting Groq |
| `GOOGLE_CLIENT_SECRET` | Optional OAuth client secret; use only with the test callback URI |
| `RESEND_API_KEY` | Optional verification/invitation email API key; use a test sender/domain and do not send real messages without approval |
| `PAYSTACK_SECRET_KEY` | Optional Paystack test secret; never use a live key on the test app |
| `PADDLE_API_KEY` | Optional Paddle sandbox API key; never use a live key on the test app |
| `PADDLE_WEBHOOK_SECRET` | Optional secret for the test/sandbox notification destination |

### Test Atlas verification (manual, test-only)

Before configuring the app, verify the separate Atlas database named exactly `contractclear-test` with:

```sh
MONGODB_URI='(set privately in your shell; do not paste into chat or commit)' npm run verify:mongodb:test
```

The script refuses any other database name, never prints the URI, credentials, or raw MongoDB driver errors, and does not build or modify application indexes. It checks connectivity, commits an insert/update transaction using a uniquely keyed synthetic record in the dedicated `_test_connectivity_checks` collection, deletes that record in a `finally` cleanup, and compares all declared model indexes with Atlas—including the `ContractReport.expireAt` zero-second TTL index (`contract_report_expire_at_ttl`). TTL deletion is asynchronous; this script checks index configuration, not actual expiry timing. Missing indexes are reported but not repaired; have a reviewed migration/admin operation apply them, then rerun.

Use an Atlas database user dedicated to this test database, with `readWrite` on `contractclear-test`. The scratch collection must be creatable on first run (Atlas built-in `readWrite` includes create-collection rights). Transactions require a replica-set-capable Atlas cluster; add the client's current outbound IP to the Atlas network access list. No Atlas access was made as part of this preparation. Never use production credentials or data.

Environment variable needed to run the verifier: `MONGODB_URI` (the URI must name `contractclear-test`). The app separately uses `MONGOOSE_AUTO_INDEX=true` to create declared indexes automatically at app startup; do not rely on startup index creation as a substitute for running this read-only index verification. The verifier itself sets auto-indexing off.

### Server-side configuration (not secrets, still do not expose unnecessarily)

| Variable | Test purpose |
|---|---|
| `NODE_ENV` | Set to `production` by the app manager |
| `PORT` | Assigned by Passenger; do not set manually unless AfeesHost instructs you |
| `NEXT_PUBLIC_APP_URL` | Public app origin; set to `https://contractclear-test.hizakilabs.com` **before build** because Next can inline public variables |
| `AUTH_URL` | Auth.js canonical test origin: `https://contractclear-test.hizakilabs.com` |
| `EMAIL_FROM` | Verified test sender identity; not a credential |
| `AI_PROVIDER`, `AI_MODEL`, `GEMINI_MODEL`, `DEEPSEEK_MODEL`, `GROQ_MODEL` | Select and name the test provider/model; selecting a paid model can incur API charges |
| `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_MODEL`, `GEMINI_FALLBACK_MODEL`, `AI_FALLBACK_MODELS` | Optional sequential model fallbacks. Each attempted fallback/retry may add cost; keep empty for first tests |
| `AI_MAX_RETRIES`, `AI_RETRY_BASE_MS`, `AI_TOTAL_TIMEOUT_MS`, `AI_PROVIDER_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS`, `AI_MAX_INPUT_CHARS` | Retry/delay, total/provider time budgets, output and input bounds; keep conservative and monitor usage |
| `DEEPSEEK_BASE_URL` | API base URL; leave at the documented default unless a reviewed endpoint is required |
| `GOOGLE_CLIENT_ID` | Optional test OAuth client ID; configure callback `https://contractclear-test.hizakilabs.com/api/auth/callback/google` in Google Cloud |
| `MONGOOSE_AUTO_INDEX` | Keep `true` on the isolated test database so declared indexes (including TTL) are created |
| `MAX_UPLOAD_BYTES` | Keep at `4194304` (4 MiB) or lower; host proxy/body limits must also be configured |
| `CONTRACT_VAULT_ENABLED` | Keep `false`; do not retain test reports in Vault |
| `PAYSTACK_CALLBACK_URL` | Optional test callback origin; use only the test hostname |
| `PAYSTACK_PLAN_*_CODE` | Optional test plan identifiers. Use only Paystack test-mode plans and values matching the code's catalog; legacy Basic/Pro variables are compatibility-only |
| `PADDLE_ENVIRONMENT` | `sandbox` only |
| `PADDLE_PRICE_*` | Optional Paddle sandbox price IDs; never put production IDs in test settings |

### Browser-public values (`NEXT_PUBLIC_*`)

Only these values are intentionally browser-readable; they are not secrets:

- `NEXT_PUBLIC_APP_URL`: canonical public test origin. Never put credentials or tokens in it.
- `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`: Paddle **sandbox** client token, only if sandbox checkout is being tested. This is designed to be public, unlike `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET`.
- `NEXT_PUBLIC_PADDLE_ENVIRONMENT`: `sandbox` for the test app.

Never put a secret in a `NEXT_PUBLIC_` name. The `PADDLE_PRICE_*` identifiers and Paystack plan codes are server-side configuration, not browser values.

## Isolation and privacy gates

1. Use an isolated MongoDB test database (for example, database name `contractclear_test`) with a unique least-privilege user and a narrow allow-list for AfeesHost's confirmed outbound IP. Never reuse the production URI or a production backup.
2. Generate fresh test-only auth/session secrets. Use sandbox-only OAuth, Resend, Paystack, and Paddle configuration. Keep all payment providers unconfigured for basic synthetic UI testing.
3. Start with the built-in synthetic demo. It performs no upload, provider request, payment, or report write. For any real-provider smoke test, use synthetic documents only and set a small provider quota/budget first.
4. Before actual contract text is used, review the selected model provider's current contractual data-processing terms, retention/training controls, processing regions, subprocessors, and account configuration. The app sends extracted contract text to the selected external AI provider after masking some common Nigerian identity/contact patterns; masking is incomplete and does not remove all names, business secrets, addresses, financial terms, or other personal data. The entire relevant text may be sent for analysis, comparison, or Q&A. Do not infer that a provider offers zero retention or no training without checking the account's active terms/settings.
5. Check cPanel access/error logs and provider logs for retention and access scope. Application error logs are designed to avoid logging contract text/PII mappings, but the host may separately log request metadata, IPs, paths, and errors.
6. Keep `CONTRACT_VAULT_ENABLED=false`. Original files and extracted source text are not saved by analysis APIs; structured reports (including summaries and quoted clauses that may contain personal data) are written to MongoDB with a roughly 24-hour TTL unless Vault is explicitly enabled. MongoDB TTL deletion is asynchronous, not an exact deletion deadline. User-initiated report deletion is implemented, but there is **no complete account-deletion workflow** to remove all user, billing, team, report, and provider-linked records. This is a launch blocker for real-user account lifecycle claims; do not treat dropping the test database as evidence that production account deletion works.
7. Rate limits are process-local. Passenger may run more than one worker, so limits can multiply or reset; they are not a shared/global cost-control mechanism. Before public exposure, ask the host about a WAF/shared rate-limit layer and add provider-side budgets/alerts.

## Test and acceptance checklist

Run locally or in the test app only after the matching environment is configured:

```bash
node --version                 # must be 22.x on cPanel
npm ci
npm run lint
npm run typecheck
npm test
npm audit
npm run build
PORT=3188 NODE_ENV=production npm run start:cpanel
```

For the cPanel smoke test, use the Passenger startup file `app.js` rather than the last command, and verify in browser/network tools:

- Missing credentials prevent startup; without a valid Basic Auth header, every path returns `401` and a `WWW-Authenticate` challenge. Valid test credentials allow the test app through. Confirm the host uses HTTPS and the password is never sent over HTTP.
- HTTPS homepage, sign-in/register pages, CSS, and static assets load under the test hostname.
- Built-in synthetic demo displays; no AI key, upload, database write, or payment is needed for that route.
- Upload rejects unsupported, empty, and >4 MiB files client-side and server-side; verify proxy request-size behavior.
- Test-only authentication works only after MongoDB/email settings are configured. OAuth callback, verification link and email sender all use the test origin.
- A synthetic analysis has correct page-linked quotations and explicit review warnings; check test-provider usage/quota. Do not use real contracts.
- Test report export, report deletion, expiry behavior, compare/Q&A only when synthetic test credentials and entitlements are ready.
- Exercise auth, payment initialization, cancellation, and webhooks only against provider sandboxes; verify signatures and ensure no production catalog IDs exist in the test environment.
- Restart the Node app and verify the test URL, environment values, application logs, MongoDB TTL index, and test-only database separation.

Do not proceed to test-host DNS changes until the owner approves and AfeesHost confirms the app-manager behavior. Do not point `contractclear.hizakilabs.com` at this test app. Production requires a separate reviewed deployment, database, credentials, DNS/TLS change, legal/privacy review, and explicit approval.

## Current blockers / facts not yet verified

- SSH access, Git deployment permissions, app root, Passenger behavior, outbound IP, request limits, execution timeout, resource limits, and exact AfeesHost account features have not been verified.
- DNS and TLS for either hostname have not been changed or checked by this workspace.
- No credentials, test database, provider account, cPanel application, or live integration has been connected.
- The app currently has no full account-erasure workflow. Report deletion and temporary TTL are not equivalent to erasing account/team/payment records.
