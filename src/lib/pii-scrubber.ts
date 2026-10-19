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
