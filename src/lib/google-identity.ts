export interface VerifiedGoogleIdentity {
  email: string;
  emailVerified: Date;
}

/** Resolve a Google identity only when Google confirms the email or an adapter already did. */
export function resolveVerifiedGoogleIdentity(input: {
  userEmail?: string | null;
  userEmailVerified?: Date | null;
  profile?: Record<string, unknown> | null;
  verifiedAt?: Date;
}): VerifiedGoogleIdentity | null {
  const email = input.userEmail?.trim().toLowerCase();
  if (!email) return null;

  const profileEmail = typeof input.profile?.email === "string"
    ? input.profile.email.trim().toLowerCase()
    : null;
  if (profileEmail && profileEmail !== email) return null;

  const emailVerified = input.userEmailVerified ?? (
    input.profile?.email_verified === true ? input.verifiedAt ?? new Date() : null
  );
  if (!emailVerified) return null;

  return { email, emailVerified };
}
