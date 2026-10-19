const LOCAL_DEVELOPMENT_SECRET = "contract-clear-ai-local-development-only-not-for-production-v1";

/**
 * Auth.js requires a secret even for an unauthenticated local session request.
 * Keep local development usable when a developer has not configured .env.local yet,
 * but never provide a production fallback. Set a generated AUTH_SECRET before deployment.
 */
export function getAuthSecret(): string | undefined {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "development") return LOCAL_DEVELOPMENT_SECRET;
  return undefined;
}
