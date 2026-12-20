"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Copy,
  FileText,
  Info,
  MessageCircleQuestion,
  ShieldCheck,
} from "lucide-react";
import type { ContractReport, GroundedAnswer } from "@/lib/gemini";
import { PdfExportButton } from "@/components/pdf-export-button";

export interface AnalyzedPage {
  page: number;
  text: string;
}

export interface AnalysisResult {
  /** True only for the local fictional walkthrough; demo results are never persisted. */
  isDemo?: boolean;
  reportId: string;
  report: ContractReport;
  fileName: string;
  fileType: string;
  pageCount: number;
  pageCountEstimated: boolean;
  analyzedPageCount: number;
  lockedPageCount: number;
  fullScan: boolean;
  pages: AnalyzedPage[];
  documentSessionToken: string;
  verification: {
    verifiedQuoteCount: number;
    unverifiedQuoteCount: number;
    findings: string[];
  };
  reportExpiresAt: string | null;
  vaultStored: boolean;
  coverageLabel?: string;
}

type Tab = "overview" | "clauses" | "obligations" | "questions";
interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  citations?: GroundedAnswer["citations"];
  notFound?: boolean;
}

function prettyDate(value: string | null | undefined): string {
  if (!value) return "Not stated in the analyzed text";
  return value;
}

function RiskTag({ value }: { value: string }) {
  return <span className={`risk-label risk-label-${value.toLowerCase()}`}>{value} review priority</span>;
}

/** Let users tailor a suggested negotiation draft and copy it without changing the source report. */
function EditableCounterProposal({ label, value }: { label: string; value: string }) {
  const [draft, setDraft] = useState(value);
  const [copyStatus, setCopyStatus] = useState("");

  async function copyDraft() {
    const text = draft.trim();
    if (!text) {
      setCopyStatus("Add wording before copying.");
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const temporaryInput = document.createElement("textarea");
        temporaryInput.value = text;
        temporaryInput.setAttribute("readonly", "");
        temporaryInput.style.position = "fixed";
        temporaryInput.style.opacity = "0";
        document.body.appendChild(temporaryInput);
        let copied = false;
        try {
          temporaryInput.select();
          copied = document.execCommand("copy");
        } finally {
          temporaryInput.remove();
        }
        if (!copied) throw new Error("Clipboard copy was denied");
      }
      setCopyStatus("Copied. Review and tailor it before sending.");
    } catch {
      setCopyStatus("Copy was blocked. Select the text above and copy it manually.");
    }
  }

  return (
    <div className="counterproposal-editor">
      <label>
        <strong>{label}</strong>
        <textarea
          className="form-control"
          rows={3}
          maxLength={2000}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setCopyStatus("");
          }}
        />
      </label>
      <button className="button button-secondary button-small" type="button" onClick={() => void copyDraft()} disabled={!draft.trim()}>
        <Copy size={13} aria-hidden="true" /> Copy wording
      </button>
      <span className="counterproposal-status" role="status" aria-live="polite">{copyStatus}</span>
    </div>
  );
}

function ChatPanel({ result, isPro }: { result: AnalysisResult; isPro: boolean }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanQuestion = question.trim();
    if (!cleanQuestion || pending) return;
    setPending(true);
    setError("");
    setMessages((current) => [...current, { role: "user", text: cleanQuestion }]);
    setQuestion("");
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId: result.reportId,
          documentSessionToken: result.documentSessionToken,
          pages: result.pages,
          question: cleanQuestion,
        }),
      });
      const payload = (await response.json()) as { answer?: GroundedAnswer; error?: string };
      if (!response.ok || !payload.answer) {
        setError(payload.error || "The answer could not be retrieved. Try again.");
        setMessages((current) => current.slice(0, -1));
        setQuestion(cleanQuestion);
        return;
      }
      setMessages((current) => [...current, {
        role: "assistant",
        text: payload.answer!.answer,
        citations: payload.answer!.citations,
        notFound: payload.answer!.notFoundInContract,
      }]);
    } catch {
      setError("The question could not be sent. Check your connection and try again.");
      setMessages((current) => current.slice(0, -1));
      setQuestion(cleanQuestion);
    } finally {
      setPending(false);
    }
  }

  if (result.isDemo) {
    return (
      <div className="info-banner"><Info size={16} /> This synthetic walkthrough has no live document Q&amp;A. Nothing was uploaded or sent to an AI provider.</div>
    );
  }

  if (!isPro) {
    return (
      <div className="feature-gate">
        <span className="feature-gate-icon"><MessageCircleQuestion size={22} /></span>
        <h3>Grounded contract Q&amp;A is a Pro feature</h3>
        <p>Ask questions against the pages you uploaded. Answers cite source pages and say when something is not stated.</p>
        <Link className="button button-primary button-small" href="/#plans">Explore Pro</Link>
      </div>
    );
  }

  if (!result.documentSessionToken || !result.pages.length) {
    return (
      <div className="info-banner"><Info size={16} /> This saved report does not contain a temporary source-text session. Upload the contract again to start a new grounded Q&amp;A session.</div>
    );
  }

  return (
    <div className="chat-panel">
      <p className="chat-disclaimer"><ShieldCheck size={14} /> Answers are based on the uploaded pages, not general legal advice. Check every cited passage in the original document.</p>
      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? <div className="source-empty">Ask about a deadline, payment trigger, notice period, or clause. Chat history stays in this browser session only.</div> : null}
        {messages.map((message, index) => (
          <article className={`chat-message is-${message.role}`} key={`${message.role}-${index}`}>
            <span className="chat-message-label">{message.role === "user" ? "Your question" : "ContractClear AI"}</span>
            <p>{message.text}</p>
            {message.notFound ? <div className="chat-citation"><strong>Not found:</strong> The requested information was not identified in the uploaded contract text.</div> : null}
            {message.citations?.map((citation, citationIndex) => (
              <div className="chat-citation" key={`${citation.page}-${citationIndex}`}><strong>Page {citation.page}:</strong> “{citation.quote}”</div>
            ))}
          </article>
        ))}
        {pending ? <div className="chat-message is-assistant"><span className="chat-message-label">ContractClear AI</span><p>Checking the uploaded contract…</p></div> : null}
      </div>
      {error ? <div className="error-banner" role="alert"><AlertCircle size={15} /> {error}</div> : null}
      <form className="chat-form" onSubmit={(event) => void ask(event)}>
        <label className="visually-hidden" htmlFor={`contract-question-${result.reportId}`}>Ask a question about this contract</label>
        <textarea
          className="form-control"
          id={`contract-question-${result.reportId}`}
          maxLength={2000}
          placeholder="What is the notice period for termination?"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          required
        />
        <button className="button button-primary button-small" type="submit" disabled={pending || !question.trim()}>
          {pending ? "Checking…" : "Ask"}
        </button>
      </form>
    </div>
  );
}

function OverviewPanel({ result }: { result: AnalysisResult }) {
  const report = result.report;
  const metadata = report.coreMetadata;
  return (
    <div className="report-content">
      <div className="report-summary-card">
        <div className="score-gauge" style={{ "--score": report.riskScore, "--score-color": report.riskLevel === "LOW" ? "#5eaa79" : report.riskLevel === "MODERATE" ? "#d8a84e" : "#b3473e" } as CSSProperties} aria-label={`Review priority score ${report.riskScore} out of 100`}>
          <div className="score-gauge-inner"><span><span className="score-number">{report.riskScore}</span><span className="score-denom">/ 100</span></span></div>
        </div>
        <div className="report-summary-copy">
          <RiskTag value={report.riskLevel} />
          <h3>Review priority, not a verdict</h3>
          <p>{report.plainEnglishSummary}</p>
        </div>
      </div>

      <div className="report-meta-grid">
        {[
          ["Parties identified", metadata.parties.join("; ") || "Not stated"],
          ["Effective date", prettyDate(metadata.effectiveDate)],
          ["Renewal / expiry", prettyDate(metadata.renewalOrExpiryDate)],
          ["Payment terms", prettyDate(metadata.paymentTerms)],
          ["Termination notice", prettyDate(metadata.terminationNotice)],
          ["Governing law stated", prettyDate(metadata.governingLaw)],
          ["Liability cap", prettyDate(metadata.liabilityCap)],
          ["IP ownership", prettyDate(metadata.ipOwnership)],
        ].map(([label, value]) => (
          <div className="report-meta-item" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>

      <div className="report-section-title">Key obligations and dates <small>{report.topObligations.length} prompts</small></div>
      {report.topObligations.length ? (
        <ul className="obligation-list">
          {report.topObligations.map((item, index) => (
            <li className="obligation-item" key={`${item.page}-${index}`}>
              <span className="obligation-number">{index + 1}</span>
              <span><strong>{item.obligation}</strong><span>{item.deadlineOrTrigger} · Page {item.page}</span></span>
            </li>
          ))}
        </ul>
      ) : <div className="empty-state">No obligations were returned. Check the original contract for dates and triggers.</div>}

      {report.consistencyWarnings.length ? (
        <>
          <div className="report-section-title">Consistency prompts <small>Worth checking against the original</small></div>
          <ul className="warning-list">{report.consistencyWarnings.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </>
      ) : null}
      {result.verification.unverifiedQuoteCount > 0 ? (
        <div className="warning-banner"><AlertCircle size={15} /> {result.verification.unverifiedQuoteCount} quote(s) could not be confirmed against the extracted source. Check the original pages before relying on those passages.</div>
      ) : result.verification.verifiedQuoteCount > 0 ? (
        <div className="success-banner"><CheckCircle2 size={15} /> {result.verification.verifiedQuoteCount} quoted passage(s) were checked against the extracted contract text.</div>
      ) : null}
    </div>
  );
}

function ClausesPanel({ result }: { result: AnalysisResult }) {
  const clauses = result.report.clauseRiskMap;
  const missing = result.report.missingClauses;
  return (
    <div className="report-content">
      <div className="info-banner"><Info size={15} /> These are questions to discuss before signing—not legal conclusions, enforceability decisions, or a safe-to-sign assessment.</div>
      <div className="report-section-title">Clause observations <small>{clauses.length} clauses</small></div>
      {clauses.length ? (
        <div className="clause-list">
          {clauses.map((clause, index) => (
            <article className="clause-card" data-status={clause.status} key={`${clause.id}-${index}`}>
              <div className="clause-card-head">
                <div className="clause-title-group">
                  <h4>{clause.clauseTitle}</h4>
                  <p>{clause.plainExplanation}</p>
                </div>
                <RiskTag value={clause.status === "RED" ? "HIGH" : clause.status === "AMBER" ? "MODERATE" : "LOW"} />
              </div>
              <div className="clause-card-body">
                <p className="clause-quote">
                  “{clause.exactQuote || clause.paragraph}”
                  <cite>Page {clause.page} · {clause.verifiedInSource ? <span className="verification-note"><BadgeCheck size={12} /> Quote verified in extracted source</span> : <span className="verification-note is-unverified"><AlertCircle size={12} /> Not verified against source</span>}</cite>
                </p>
                <p className="clause-title-group"><strong>Why it may matter:</strong> {clause.whyItMatters}</p>
                <details className="clause-actions">
                  <summary><ChevronDown size={13} /> Suggested discussion wording</summary>
                  <EditableCounterProposal label="Polite draft" value={clause.counterProposals.polite} />
                  <EditableCounterProposal label="More direct draft" value={clause.counterProposals.firm} />
                  <EditableCounterProposal label="Formal draft to review with counsel" value={clause.counterProposals.legal} />
                </details>
              </div>
            </article>
          ))}
        </div>
      ) : <div className="empty-state">No clause observations were returned. This does not mean the agreement is safe or approved to sign.</div>}

      <div className="report-section-title">Terms to consider discussing <small>{missing.length} prompts</small></div>
      {missing.length ? (
        <div className="missing-list">
          {missing.map((item, index) => (
            <article className="missing-card" key={`${item.clauseName}-${index}`}>
              <div className="missing-card-top"><h4>{item.clauseName}</h4><span className={`risk-label ${item.importance === "HIGH" ? "risk-label-high" : "risk-label-moderate"}`}>{item.importance} review priority</span></div>
              <p>{item.recommendedWording}</p>
            </article>
          ))}
        </div>
      ) : <div className="empty-state">No missing-term prompts were returned. Check whether these protections are relevant to your agreement.</div>}
    </div>
  );
}

export function ReportView({
  result,
  isPro = false,
  onReset,
}: {
  result: AnalysisResult;
  isPro?: boolean;
  onReset?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const report = result.report;
  const expiration = result.isDemo
    ? "Synthetic sample only · no upload, AI request, or report storage."
    : result.reportExpiresAt
      ? `Temporary report; it expires around ${new Date(result.reportExpiresAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}.`
      : result.vaultStored
        ? "Stored in your enabled Vault. You can delete it or turn Vault off in your dashboard."
        : "Temporary report; stored for up to 24 hours.";

  return (
    <section className="results-region" aria-labelledby="results-title">
      <div className="results-heading">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> {result.isDemo ? "Synthetic demo walkthrough" : "Contract review ready"}</span>
          <h2 id="results-title">{result.fileName}</h2>
          <p>{result.coverageLabel ?? `${result.analyzedPageCount} page(s) analyzed · ${result.fullScan ? "Full scan" : "Free preview"}`} · {expiration}</p>
        </div>
        <div className="results-actions">
          <PdfExportButton report={report} fileName={result.fileName} verifiedQuoteCount={result.verification.verifiedQuoteCount} unverifiedQuoteCount={result.verification.unverifiedQuoteCount} reportExpiresAt={result.reportExpiresAt} />
          {onReset ? <button className="button button-quiet button-small" type="button" onClick={onReset}>New review</button> : null}
        </div>
      </div>

      {result.pages.length > 0 && !result.fullScan && result.lockedPageCount > 0 ? (
        <div className="preview-paywall">
          <div className="preview-paywall-copy"><CircleHelp size={17} /><span><strong>Free preview — first two pages only</strong>The remaining {result.lockedPageCount} page(s) were not analyzed. Choose a full scan plan or a one-off scan for the entire document.</span></div>
          <Link className="button button-primary button-small" href="/#plans">Unlock a full scan</Link>
        </div>
      ) : null}

      <div className="results-layout">
        <aside className="source-panel" aria-label="Uploaded source pages">
          <div className="panel-header">
            <div><div className="panel-header-title"><FileText size={15} /> Source pages</div><small>{result.pageCountEstimated ? "Estimated page count" : `${result.pageCount} page(s)`}</small></div>
            <span className="pill">{result.fileType.toUpperCase()}</span>
          </div>
          {result.pages.length ? (
            <div className="page-stack">
              {result.pages.map((page) => (
                <article className="source-page" key={page.page}>
                  <div className="source-page-title"><span>Page {page.page}</span><span>{page.text.length.toLocaleString()} characters</span></div>
                  <pre className="source-page-text">{page.text || "No selectable text was extracted from this page."}</pre>
                </article>
              ))}
            </div>
          ) : <div className="source-empty">The original document text is not stored with this report. Upload the file again to start a new grounded review.</div>}
        </aside>

        <div className="analysis-panel">
          <div className="analysis-toolbar">
            <span className="analysis-toolbar-title">Review report</span>
            <span className="verification-note"><ShieldCheck size={13} /> Informational, not legal advice</span>
          </div>
          <div className="analysis-tabs" role="tablist" aria-label="Report sections">
            {([
              ["overview", "Overview"],
              ["clauses", "Clauses & gaps"],
              ["obligations", "Obligations"],
              ["questions", "Ask the contract"],
            ] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} type="button" onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          {tab === "overview" ? <OverviewPanel result={result} /> : null}
          {tab === "clauses" ? <ClausesPanel result={result} /> : null}
          {tab === "obligations" ? (
            <div className="report-content">
              <div className="report-section-title">Key obligations and dates <small>{report.topObligations.length} prompts</small></div>
              {report.topObligations.length ? (
                <ul className="obligation-list">{report.topObligations.map((item, index) => <li className="obligation-item" key={`${item.page}-${index}`}><span className="obligation-number">{index + 1}</span><span><strong>{item.obligation}</strong><span>{item.deadlineOrTrigger} · Page {item.page}</span></span></li>)}</ul>
              ) : <div className="empty-state">No obligations were returned. Check the original contract for dates and triggers.</div>}
              <div className="report-section-title">Metadata and consistency</div>
              <div className="report-meta-grid">
                {[["Contract type", report.documentType], ["Selected context", report.jurisdiction], ["Governing-law term", report.coreMetadata.governingLaw], ["Termination notice", report.coreMetadata.terminationNotice]].map(([label, value]) => <div className="report-meta-item" key={label}><span>{label}</span><strong>{value || "Not stated"}</strong></div>)}
              </div>
              {report.consistencyWarnings.length ? <ul className="warning-list">{report.consistencyWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
            </div>
          ) : null}
          {tab === "questions" ? <ChatPanel result={result} isPro={isPro} /> : null}
        </div>
      </div>
      <p className="results-legal-note"><ShieldCheck size={14} /> ContractClear AI is informational issue-spotting, not formal legal advice or approval to sign. Verify terms against your original contract and consult a qualified legal practitioner before executing an agreement.</p>
    </section>
  );
}
