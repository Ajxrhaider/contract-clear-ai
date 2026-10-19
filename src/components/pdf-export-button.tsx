"use client";

import { useState } from "react";
import { FileDown, LoaderCircle } from "lucide-react";
import { jsPDF } from "jspdf";
import type { ContractReport } from "@/lib/gemini";

function pdfText(value: string): string {
  return value
    .replace(/₦/g, "NGN ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/•/g, "|")
    .replace(/\u00a0/g, " ");
}

function cleanFilePart(value: string): string {
  return value
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70) || "contract-review";
}

export function PdfExportButton({
  report,
  fileName,
  verifiedQuoteCount,
  unverifiedQuoteCount,
  reportExpiresAt,
  className = "button button-secondary button-small",
}: {
  report: ContractReport;
  fileName: string;
  verifiedQuoteCount?: number;
  unverifiedQuoteCount?: number;
  reportExpiresAt?: string | null;
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function exportPdf() {
    setError("");
    setPending(true);
    try {
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 17;
      const textWidth = pageWidth - margin * 2;
      let y = 19;

      const addPage = () => {
        pdf.addPage();
        y = 19;
      };
      const ensureSpace = (height: number) => {
        if (y + height > pageHeight - 22) addPage();
      };
      const addSection = (title: string) => {
        ensureSpace(13);
        y += 4;
        pdf.setFillColor(232, 244, 237);
        pdf.roundedRect(margin, y - 4.5, textWidth, 8, 1.5, 1.5, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(10);
        pdf.setTextColor(20, 92, 69);
        pdf.text(pdfText(title), margin + 3, y + 1);
        y += 10;
      };
      const addParagraph = (text: string, options: { size?: number; bold?: boolean; indent?: number; color?: [number, number, number]; gap?: number } = {}) => {
        const normalized = pdfText(text || "Not stated in the provided text.");
        const size = options.size ?? 9;
        const indent = options.indent ?? 0;
        pdf.setFont("helvetica", options.bold ? "bold" : "normal");
        pdf.setFontSize(size);
        pdf.setTextColor(...(options.color ?? [54, 68, 60]));
        const lines = pdf.splitTextToSize(normalized, textWidth - indent);
        const lineHeight = size * 0.43;
        for (const line of lines) {
          ensureSpace(lineHeight + 1);
          pdf.text(line, margin + indent, y);
          y += lineHeight;
        }
        y += options.gap ?? 2;
      };
      const addLabelValue = (label: string, value: string) => {
        ensureSpace(11);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.setTextColor(107, 125, 114);
        pdf.text(pdfText(label.toUpperCase()), margin, y);
        y += 4;
        addParagraph(value, { size: 8.5, gap: 1 });
      };

      // Brand header and report summary.
      pdf.setFillColor(20, 92, 69);
      pdf.roundedRect(margin, y - 2, 9, 9, 2, 2, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(255, 255, 255);
      pdf.text("CC", margin + 1.5, y + 4);
      pdf.setTextColor(20, 92, 69);
      pdf.setFontSize(9);
      pdf.text("HIZAKI LABS | CONTRACTCLEAR AI", margin + 12, y + 1);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.setTextColor(104, 120, 110);
      pdf.text("INFORMATIONAL CONTRACT REVIEW", margin + 12, y + 5);
      y += 17;

      pdf.setTextColor(23, 37, 30);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(19);
      const titleLines = pdf.splitTextToSize(pdfText(report.documentType || "Contract review"), textWidth);
      pdf.text(titleLines, margin, y);
      y += titleLines.length * 8 + 2;
      addParagraph(`Source document: ${fileName}`, { size: 8, color: [100, 116, 107], gap: 1 });
      addParagraph(`Prepared: ${new Date().toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}`, { size: 8, color: [100, 116, 107], gap: 5 });

      pdf.setFillColor(248, 251, 249);
      pdf.setDrawColor(220, 230, 223);
      pdf.roundedRect(margin, y, textWidth, 28, 3, 3, "FD");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 107);
      pdf.text("REVIEW PRIORITY | INFORMATIONAL ONLY", margin + 4, y + 6);
      pdf.setFontSize(17);
      pdf.setTextColor(23, 37, 30);
      pdf.text(`${report.riskScore}/100`, margin + 4, y + 15);
      pdf.setFontSize(8);
      pdf.setTextColor(20, 92, 69);
      pdf.text(pdfText(report.riskLevel), margin + 36, y + 15);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 107);
      pdf.text("This is a prioritization cue, not an assessment of enforceability or signing safety.", margin + 4, y + 22);
      y += 34;

      addSection("Plain-English summary");
      addParagraph(report.plainEnglishSummary, { size: 9.2, gap: 3 });

      addSection("Key contract details");
      const metadata = report.coreMetadata;
      [
        ["Parties", metadata.parties?.join("; ")],
        ["Effective date", metadata.effectiveDate],
        ["Renewal / expiry", metadata.renewalOrExpiryDate],
        ["Payment terms", metadata.paymentTerms],
        ["Termination notice", metadata.terminationNotice],
        ["Governing law stated", metadata.governingLaw],
        ["Liability cap", metadata.liabilityCap],
        ["IP ownership", metadata.ipOwnership],
      ].forEach(([label, value]) => addLabelValue(label || "Detail", value || "Not stated in the analyzed text."));

      addSection("Obligations and dates to track");
      if (!report.topObligations.length) addParagraph("No obligations were returned in this report.", { size: 8.5 });
      report.topObligations.forEach((item, index) => {
        addParagraph(`${index + 1}. ${item.obligation}`, { size: 8.5, bold: true, gap: 0 });
        addParagraph(`Trigger / date: ${item.deadlineOrTrigger} | Source page: ${item.page}`, { size: 8, indent: 4, color: [100, 116, 107], gap: 3 });
      });

      addSection("Issues to discuss before signing");
      if (!report.clauseRiskMap.length) addParagraph("No clause observations were returned. This does not mean the contract is safe or approved for signing.", { size: 8.5 });
      report.clauseRiskMap.forEach((clause, index) => {
        addParagraph(`${index + 1}. ${clause.clauseTitle} | ${clause.status} | Page ${clause.page}`, { size: 9, bold: true, color: [23, 37, 30], gap: 1 });
        if (clause.exactQuote) {
          addParagraph(`Source wording${clause.verifiedInSource ? " (verified against extracted text)" : " (not verified; check the original page)"}: “${clause.exactQuote}”`, {
            size: 8,
            indent: 3,
            color: clause.verifiedInSource ? [75, 98, 82] : [125, 83, 14],
            gap: 1,
          });
        }
        addParagraph(`Plain-language explanation: ${clause.plainExplanation}`, { size: 8.3, gap: 1 });
        addParagraph(`Why it may matter: ${clause.whyItMatters}`, { size: 8.3, gap: 1 });
        addParagraph(`Possible discussion wording: ${clause.counterProposals.polite}`, { size: 8, indent: 3, gap: 1 });
        y += 1;
      });

      addSection("Terms to consider discussing");
      if (!report.missingClauses.length) addParagraph("No missing-term prompts were returned. This is not confirmation that every relevant term is present.", { size: 8.5 });
      report.missingClauses.forEach((item) => {
        addParagraph(`${item.clauseName} | ${item.importance} priority to review`, { size: 8.7, bold: true, gap: 1 });
        addParagraph(item.recommendedWording, { size: 8.2, indent: 3, gap: 3 });
      });

      addSection("Consistency questions");
      if (!report.consistencyWarnings.length) addParagraph("No cross-reference or consistency prompts were returned.", { size: 8.5 });
      report.consistencyWarnings.forEach((warning, index) => addParagraph(`${index + 1}. ${warning}`, { size: 8.3, gap: 2 }));

      addSection("Verification and limitations");
      addParagraph(`Source quote checks: ${verifiedQuoteCount ?? 0} verified; ${unverifiedQuoteCount ?? 0} not verified. Check every quotation against the original contract before relying on it.`, { size: 8.3 });
      addParagraph(`Governing context selected: ${report.jurisdiction}. Issue-spotting is informational only, may miss relevant issues, and is not legal advice, a legal opinion, an enforceability conclusion, or approval to sign.`, { size: 8.3 });
      addParagraph("Consult a qualified legal practitioner familiar with the relevant jurisdiction and current facts before executing a binding agreement.", { size: 8.3, bold: true });
      addParagraph(
        reportExpiresAt
          ? `Temporary report storage expires around ${new Date(reportExpiresAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}; MongoDB TTL deletion may occur later.`
          : "Report history was stored only because Vault was explicitly enabled for this eligible account. Turn Vault off or delete an individual report from the dashboard to remove stored history.",
        { size: 7.7, color: [100, 116, 107], gap: 0 },
      );

      const pages = pdf.getNumberOfPages();
      for (let page = 1; page <= pages; page += 1) {
        pdf.setPage(page);
        const state = pdf.GState({ opacity: 0.16 });
        pdf.setGState(state);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(29);
        pdf.setTextColor(143, 160, 149);
        pdf.text("INFORMATIONAL | NOT LEGAL ADVICE", pageWidth / 2, pageHeight / 2, {
          align: "center",
          angle: -35,
          maxWidth: pageWidth - 22,
        });
        pdf.setGState(pdf.GState({ opacity: 1 }));
        pdf.setDrawColor(220, 230, 223);
        pdf.setLineWidth(0.25);
        pdf.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor(100, 116, 107);
        pdf.text("Hizaki Labs | ContractClear AI | Informational assistance only - not legal advice", margin, pageHeight - 9);
        pdf.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 9, { align: "right" });
      }

      pdf.save(`${cleanFilePart(fileName)}-contractclear-report.pdf`);
    } catch (exportError) {
      console.error("ContractClear AI PDF export failed:", exportError instanceof Error ? exportError.name : "unknown error");
      setError("The report PDF could not be created in this browser. Try the browser’s Print option or use a recent browser.");
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="pdf-export-control">
      <button className={className} type="button" onClick={exportPdf} disabled={pending}>
        {pending ? <LoaderCircle className="spin-icon" size={14} aria-hidden="true" /> : <FileDown size={14} aria-hidden="true" />}
        {pending ? "Preparing PDF…" : "Download watermarked PDF"}
      </button>
      {error ? <span className="checkout-error" role="alert">{error}</span> : null}
    </span>
  );
}
