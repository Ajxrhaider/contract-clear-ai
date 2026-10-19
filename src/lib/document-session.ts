import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getAuthSecret } from "@/lib/auth-secret";

export interface DocumentSessionClaims {
  version: 1;
  reportId: string;
  ownerId: string;
  documentHash: string;
  expiresAt: number;
}

function getSigningSecret(): string {
  const secret = process.env.ANALYSIS_SESSION_SECRET?.trim() || getAuthSecret();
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
