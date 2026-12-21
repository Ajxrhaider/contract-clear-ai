import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEMO_ANALYSIS_RESULT } from "@/lib/demo-contract";
import { verifyReportAgainstSource } from "@/lib/deterministic-verifier";
import type { ContractReport } from "@/lib/gemini";

const source = DEMO_ANALYSIS_RESULT.pages
  .map((page) => `[PAGE ${page.page}]\n${page.text}`)
  .join("\n");

function report(overrides: Partial<ContractReport> = {}): ContractReport {
  return structuredClone({ ...DEMO_ANALYSIS_RESULT.report, ...overrides });
}

describe("deterministic report verification", () => {
  it("checks page-linked quotations against only their cited source page", () => {
    const original = report();
    const firstQuote = original.clauseRiskMap[0].exactQuote;
    const result = verifyReportAgainstSource(original, source);

    assert.equal(result.verifiedQuoteCount, original.clauseRiskMap.length);
    assert.equal(result.unverifiedQuoteCount, 0);
    assert.equal(result.report.clauseRiskMap[0].verifiedInSource, true);
    assert.deepEqual(result.findings, []);
    assert.notEqual(result.report, original);
    assert.equal(original.clauseRiskMap[0].verifiedInSource, true);
    assert.ok(source.includes(firstQuote));
  });

  it("rejects a real quotation cited to the wrong page and preserves the finding", () => {
    const original = report();
    const clause = original.clauseRiskMap[0];
    const wrongPage = clause.page === 1 ? 2 : 1;
    const result = verifyReportAgainstSource(
      report({
        clauseRiskMap: original.clauseRiskMap.map((item, index) =>
          index === 0 ? { ...item, page: wrongPage, verifiedInSource: true } : item,
        ),
      }),
      source,
    );

    assert.equal(result.report.clauseRiskMap[0].verifiedInSource, false);
    assert.equal(result.unverifiedQuoteCount, 1);
    assert.equal(result.findings[0].code, "UNVERIFIED_QUOTE");
    assert.match(result.report.consistencyWarnings.at(-1) ?? "", /could not be verified/i);
  });

  it("flags unsupported metadata without treating unavailable values as factual claims", () => {
    const altered = report({
      coreMetadata: {
        ...DEMO_ANALYSIS_RESULT.report.coreMetadata,
        parties: ["Invented Contractor", "Not stated in supplied text"],
        effectiveDate: "2040-08-09",
        renewalOrExpiryDate: "Not stated in the supplied text",
        paymentTerms: "USD 9,999 per month",
        liabilityCap: "Not specified in supplied text",
        terminationNotice: "Not stated in supplied text",
      },
    });
    const result = verifyReportAgainstSource(altered, source);
    const codes = result.findings.map((finding) => finding.code);

    assert.ok(codes.includes("PARTY_NOT_FOUND"));
    assert.ok(codes.includes("DATE_NOT_FOUND"));
    assert.ok(codes.includes("CURRENCY_AMOUNT_NOT_FOUND"));
    assert.equal(codes.includes("NOTICE_PERIOD_NOT_FOUND"), false);
    assert.equal(result.findings.filter((finding) => finding.code === "PARTY_NOT_FOUND").length, 1);
  });

  it("fails closed when extracted source text is empty", () => {
    assert.throws(
      () => verifyReportAgainstSource(report(), " \n "),
      /Source text is required/i,
    );
  });
});
