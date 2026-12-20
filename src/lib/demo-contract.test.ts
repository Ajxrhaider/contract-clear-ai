import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ContractReportSchema } from "@/lib/gemini";
import { DEMO_ANALYSIS_RESULT } from "@/lib/demo-contract";

describe("synthetic demo review", () => {
  it("uses a schema-valid report and clearly marks its fictional nature", () => {
    assert.doesNotThrow(() => ContractReportSchema.parse(DEMO_ANALYSIS_RESULT.report));
    assert.equal(DEMO_ANALYSIS_RESULT.isDemo, true);
    assert.match(DEMO_ANALYSIS_RESULT.fileName, /SYNTHETIC/);
    assert.equal(DEMO_ANALYSIS_RESULT.documentSessionToken, "");
    assert.equal(DEMO_ANALYSIS_RESULT.reportExpiresAt, null);
    assert.equal(DEMO_ANALYSIS_RESULT.vaultStored, false);
  });

  it("keeps each verified quote verbatim in its cited synthetic source page", () => {
    for (const clause of DEMO_ANALYSIS_RESULT.report.clauseRiskMap) {
      assert.equal(clause.verifiedInSource, true);
      const citedPage = DEMO_ANALYSIS_RESULT.pages.find((page) => page.page === clause.page);
      assert.ok(citedPage, `Missing page ${clause.page} for ${clause.id}`);
      assert.ok(citedPage.text.includes(clause.exactQuote), `Quote was not found on page ${clause.page}`);
    }
  });

  it("does not disguise the example jurisdiction as legal analysis", () => {
    assert.match(DEMO_ANALYSIS_RESULT.report.jurisdiction, /demo selection only/i);
    assert.ok(DEMO_ANALYSIS_RESULT.report.consistencyWarnings.some((warning) => /synthetic/i.test(warning)));
  });
});
