import type { AnalysisResult } from "@/components/report-view";
import type { ContractReport } from "@/lib/gemini";

/** Fictional text and analysis for an offline UI walkthrough; never represents a real contract. */
export const DEMO_CONTRACT_PAGES = [
  {
    page: 1,
    text: [
      "SYNTHETIC SAMPLE — NOT A REAL AGREEMENT",
      "",
      "REMOTE DESIGN SERVICES AGREEMENT",
      "Effective date: 1 March 2026 (fictional sample date)",
      "Parties: Sample Client Ltd and Demo Contractor (both fictional)",
      "",
      "Payment. The Client will pay each undisputed invoice within fourteen (14) calendar days after receipt.",
      "",
      "Work product. Upon creation, all concepts, drafts, source files, and final work product are assigned to the Client, whether or not all invoices have been paid.",
    ].join("\n"),
  },
  {
    page: 2,
    text: [
      "SYNTHETIC SAMPLE — NOT A REAL AGREEMENT",
      "",
      "Indemnity. The Contractor will indemnify the Client against all losses, claims, costs, and expenses arising from the services, without limitation.",
      "",
      "Termination. Either party may terminate this agreement on thirty (30) days' written notice. The Client will pay for accepted work completed before termination.",
      "",
      "Governing law. This fictional example selects Nigeria (FCT Abuja). The selection is included only to demonstrate the interface and is not a statement about applicable law.",
    ].join("\n"),
  },
] as const;

const report: ContractReport = {
  documentType: "Freelance / Independent Contractor Service Agreement (synthetic sample)",
  jurisdiction: "Nigeria (FCT Abuja) — demo selection only",
  plainEnglishSummary:
    "This fictional two-page example sets a 14-day invoice window and 30-day termination notice. It also assigns work product immediately, before confirming payment, and has broad indemnity wording with no stated cap. These are discussion prompts for demonstrating the report—not conclusions about legal rights or this jurisdiction.",
  coreMetadata: {
    parties: ["Sample Client Ltd (fictional)", "Demo Contractor (fictional)"],
    effectiveDate: "1 March 2026 (fictional sample date)",
    renewalOrExpiryDate: "Not stated in this synthetic sample",
    paymentTerms: "Undisputed invoices due within 14 calendar days after receipt (sample wording)",
    terminationNotice: "30 days' written notice (sample wording)",
    governingLaw: "Nigeria (FCT Abuja) selected in this demo; not legal analysis",
    liabilityCap: "No cap identified in the synthetic sample wording",
    ipOwnership: "Assignment on creation, whether or not all invoices have been paid (sample wording)",
  },
  riskScore: 56,
  riskLevel: "MODERATE",
  topObligations: [
    {
      obligation: "Client pays each undisputed invoice.",
      deadlineOrTrigger: "Within 14 calendar days after receipt of invoice (sample clause).",
      page: 1,
    },
    {
      obligation: "Either party gives written notice to terminate.",
      deadlineOrTrigger: "30 days before termination (sample clause).",
      page: 2,
    },
  ],
  clauseRiskMap: [
    {
      id: "demo-ip-payment",
      clauseTitle: "Work ownership before payment",
      status: "AMBER",
      page: 1,
      paragraph: "Upon creation, all concepts, drafts, source files, and final work product are assigned to the Client, whether or not all invoices have been paid.",
      exactQuote: "Upon creation, all concepts, drafts, source files, and final work product are assigned to the Client, whether or not all invoices have been paid.",
      verifiedInSource: true,
      plainExplanation: "The sample transfers ownership when work is created, even if an invoice remains unpaid.",
      whyItMatters: "A freelancer may want the contract to state clearly when ownership transfers and what happens if an invoice is disputed or unpaid. The right position depends on the deal and legal advice.",
      counterProposals: {
        polite: "Could we clarify that ownership transfers after the relevant invoice has been paid in full?",
        firm: "Please revise the assignment so that rights in each deliverable transfer only after full payment for that deliverable.",
        legal: "Suggested discussion draft for counsel review: 'Upon receipt of payment in full for the applicable deliverable, Contractor assigns to Client the rights expressly identified for that deliverable.'",
      },
    },
    {
      id: "demo-unlimited-indemnity",
      clauseTitle: "Broad indemnity without a stated limit",
      status: "RED",
      page: 2,
      paragraph: "The Contractor will indemnify the Client against all losses, claims, costs, and expenses arising from the services, without limitation.",
      exactQuote: "The Contractor will indemnify the Client against all losses, claims, costs, and expenses arising from the services, without limitation.",
      verifiedInSource: true,
      plainExplanation: "The sample asks the contractor to cover a wide range of losses and does not state a monetary cap.",
      whyItMatters: "The scope, exclusions, and cap may deserve review in light of the work, insurance, and bargaining context. This tool does not decide enforceability or liability.",
      counterProposals: {
        polite: "Could we narrow this indemnity to losses caused by my proven breach or negligence and discuss a proportionate cap?",
        firm: "Please limit indemnity to specified third-party claims caused by my breach, exclude indirect losses, and set an agreed cap.",
        legal: "Discussion draft only: 'Subject to applicable exclusions, each party's aggregate liability will not exceed the fees paid or payable under this agreement during the preceding twelve months.' Ask qualified counsel to tailor this wording.",
      },
    },
  ],
  missingClauses: [
    {
      clauseName: "No clear liability cap located in this sample",
      importance: "HIGH",
      recommendedWording: "Ask whether the parties want a mutual, proportionate cap and list any intended exceptions. Have a qualified practitioner review the wording for this agreement.",
    },
  ],
  consistencyWarnings: [
    "This example is synthetic and deliberately simplified; it has not been reviewed by a lawyer and is not evidence of a real contract or legal market practice.",
  ],
};

/** A local display-only fixture: it performs no upload, provider call, payment, or database write. */
export const DEMO_ANALYSIS_RESULT: AnalysisResult = {
  isDemo: true,
  reportId: "synthetic-demo-only",
  report,
  fileName: "SYNTHETIC-SAMPLE-NOT-A-REAL-CONTRACT",
  fileType: "demo",
  pageCount: DEMO_CONTRACT_PAGES.length,
  pageCountEstimated: false,
  analyzedPageCount: DEMO_CONTRACT_PAGES.length,
  lockedPageCount: 0,
  fullScan: true,
  pages: [...DEMO_CONTRACT_PAGES],
  documentSessionToken: "",
  verification: {
    verifiedQuoteCount: report.clauseRiskMap.filter((clause) => clause.verifiedInSource).length,
    unverifiedQuoteCount: 0,
    findings: [],
  },
  reportExpiresAt: null,
  vaultStored: false,
  coverageLabel: "Synthetic example · no real document analyzed",
};
