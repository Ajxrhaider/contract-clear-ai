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
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty-five|forty|sixty|ninety)(?:\s*\(\s*(\d+)\s*\))?\s*[- ]?\s*(?:business\s+|calendar\s+)?(days?|weeks?|months?|years?)\b/gi;

  for (const match of text.matchAll(pattern)) {
    // Common legal drafting writes a duration in words followed by a numeric
    // clarification, for example “thirty (30) days”. Prefer the explicit
    // number in parentheses so it matches metadata reported as “30 days”.
    const amount = durationNumber(match[2] ?? match[1]);
    if (amount === null) continue;
    const unit = match[3].toLowerCase().replace(/s$/, "");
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
