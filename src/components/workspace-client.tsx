"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  FileText,
  GitCompareArrows,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { CONTRACT_TYPES, JURISDICTIONS } from "@/lib/contract-catalog";
import type { BillingProductKey } from "@/lib/billing-catalog";
import type { VersionComparison } from "@/lib/gemini";
import { CheckoutButton } from "@/components/checkout-button";
import { ReportView, type AnalysisResult } from "@/components/report-view";
import { DEMO_ANALYSIS_RESULT } from "@/lib/demo-contract";
import { validateContractUpload } from "@/lib/upload-validation";

interface PendingPayment {
  provider: "paystack" | "paddle";
  productKey: BillingProductKey;
  reference: string;
  email?: string;
}
interface ComparisonResult {
  comparison: VersionComparison;
  fileNameV1: string;
  fileNameV2: string;
  pageCountV1: number;
  pageCountV2: number;
  pageCountV1Estimated: boolean;
  pageCountV2Estimated: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function WorkspaceClient() {
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const isPro = session?.user?.plan === "pro" || session?.user?.plan === "lifetime";
  const canCompare = session?.user?.plan === "plus" || session?.user?.plan === "pro" || session?.user?.plan === "lifetime";
  const planName = session?.user?.plan ?? "guest";
  const [mode, setMode] = useState<"analyze" | "compare">(() => searchParams.get("mode") === "compare" ? "compare" : "analyze");
  const [file, setFile] = useState<File | null>(null);
  const [fileV1, setFileV1] = useState<File | null>(null);
  const [fileV2, setFileV2] = useState<File | null>(null);
  const [contractType, setContractType] = useState<string>(CONTRACT_TYPES[0]);
  const [jurisdiction, setJurisdiction] = useState<string>("Nigeria (FCT Abuja)");
  const [acknowledged, setAcknowledged] = useState(false);
  const [checkoutEmail, setCheckoutEmail] = useState(() => searchParams.get("email") ?? "");
  const [pendingPayment, setPendingPayment] = useState<PendingPayment | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const checkoutRequested = searchParams.get("checkout") === "guest_scan";
  const selectedPlan = session?.user?.plan ?? "free";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const value = sessionStorage.getItem("ccai.pendingPayment");
        if (!value) return;
        const parsed = JSON.parse(value) as Partial<PendingPayment>;
        if (
          parsed.productKey === "guest_scan" &&
          (parsed.provider === "paystack" || parsed.provider === "paddle") &&
          typeof parsed.reference === "string" &&
          /^[A-Za-z0-9_-]{6,150}$/.test(parsed.reference)
        ) {
          const email = typeof parsed.email === "string" ? parsed.email : "";
          setPendingPayment({ provider: parsed.provider, productKey: "guest_scan", reference: parsed.reference, email });
          if (email) setCheckoutEmail(email);
          setNotice(parsed.provider === "paystack"
            ? "Your one-off scan reference is ready. Paystack will be verified directly when you submit the document."
            : "Your Paddle scan payment is verified by signed server notification before it can be used.");
        }
      } catch {
        try { sessionStorage.removeItem("ccai.pendingPayment"); } catch { /* Browser storage may be disabled. */ }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function updateFile(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;
    if (!nextFile) return;
    const validationError = validateContractUpload(nextFile);
    if (validationError) {
      setError(validationError);
      event.target.value = "";
      return;
    }
    setError("");
    setFile(nextFile);
    // Reset the native input so selecting the same file again still emits change.
    event.target.value = "";
  }

  function updateCompareFile(which: "v1" | "v2", event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;
    if (!nextFile) return;
    const validationError = validateContractUpload(nextFile);
    if (validationError) {
      setError(`${validationError} Each version must be a valid file.`);
      event.target.value = "";
      return;
    }
    setError("");
    if (which === "v1") setFileV1(nextFile);
    else setFileV2(nextFile);
    // Reset the native input so selecting the same version again still emits change.
    event.target.value = "";
  }

  function resetReview() {
    setResult(null);
    setComparison(null);
    setFile(null);
    setFileV1(null);
    setFileV2(null);
    setError("");
    setNotice("");
    setAcknowledged(false);
  }

  function showSyntheticDemo() {
    setResult(DEMO_ANALYSIS_RESULT);
    setComparison(null);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function analyze() {
    if (!file) {
      setError("Choose a PDF or DOCX contract first.");
      return;
    }
    if (!acknowledged) {
      setError("Confirm the review and privacy notice before uploading.");
      return;
    }
    setPending(true);
    setError("");
    setNotice("");
    const formData = new FormData();
    formData.append("file", file);
    formData.append("contractType", contractType);
    formData.append("jurisdiction", jurisdiction);
    if (pendingPayment?.productKey === "guest_scan") {
      formData.append("paymentReference", pendingPayment.reference);
      formData.append("paymentProvider", pendingPayment.provider);
      if (pendingPayment.email) formData.append("email", pendingPayment.email);
    }

    try {
      const response = await fetch("/api/analyze", { method: "POST", body: formData });
      const payload = (await response.json()) as AnalysisResult & { error?: string };
      if (!response.ok) {
        setError(payload.error || "The contract could not be reviewed. Check the document and try again.");
        return;
      }
      setResult(payload);
      setComparison(null);
      if (pendingPayment?.productKey === "guest_scan") {
        try { sessionStorage.removeItem("ccai.pendingPayment"); } catch { /* Local storage is optional; the server already consumed the pass. */ }
        setPendingPayment(null);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("The upload could not be sent. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function compare() {
    if (!canCompare) {
      setError("Version comparison is available on Plus, Pro, and Lifetime plans.");
      return;
    }
    if (!fileV1 || !fileV2) {
      setError("Choose both contract versions to compare.");
      return;
    }
    if (!acknowledged) {
      setError("Confirm the review and privacy notice before uploading.");
      return;
    }
    setPending(true);
    setError("");
    setNotice("");
    const formData = new FormData();
    formData.append("fileV1", fileV1);
    formData.append("fileV2", fileV2);
    formData.append("contractType", contractType);
    formData.append("jurisdiction", jurisdiction);
    try {
      const response = await fetch("/api/compare", { method: "POST", body: formData });
      const payload = (await response.json()) as ComparisonResult & { error?: string };
      if (!response.ok) {
        setError(payload.error || "The contract versions could not be compared.");
        return;
      }
      setComparison(payload);
      setResult(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("The comparison upload could not be sent. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(checkoutEmail.trim());

  return (
    <div className="workspace-page">
      <div className="container">
        <header className="workspace-heading">
          <div>
            <span className="eyebrow"><span className="eyebrow-dot" /> Your secure review workspace</span>
            <h1>Make the fine print clearer.</h1>
            <p>Upload a contract to understand its terms and identify questions to discuss. Findings are informational, not legal advice or a decision to sign.</p>
          </div>
          {sessionStatus === "authenticated" ? (
            <div className="plan-mini-card"><span className="plan-mini-icon"><BriefcaseBusiness size={18} /></span><span className="plan-mini-copy"><strong>{planName === "lifetime" ? "Lifetime" : planName} plan</strong><span>{session?.user?.scanQuota === -1 ? "Free preview access" : `${Math.max(0, (session?.user?.scanQuota ?? 0) - (session?.user?.scansUsed ?? 0))} scan(s) remaining`}</span></span></div>
          ) : <Link className="text-link" href="/sign-in">Sign in <ArrowRight size={14} /></Link>}
        </header>

        {notice ? <div className="info-banner workspace-notice"><BadgeCheck size={16} /> {notice}</div> : null}

        {checkoutRequested ? (
          <section className="oneoff-checkout" aria-labelledby="oneoff-title">
            <div className="oneoff-copy">
              <span className="feature-icon"><FileText size={20} /></span>
              <div><h2 id="oneoff-title">Unlock one full-document scan</h2><p>One payment, no account or recurring charge. The current amount is shown on the <Link href="/#plans">plans page</Link>. Your scan unlocks only after server-side payment verification.</p></div>
            </div>
            <div className="oneoff-actions">
              <label className="visually-hidden" htmlFor="oneoff-email">Email for payment receipt</label>
              <input className="form-control" id="oneoff-email" type="email" autoComplete="email" required maxLength={254} placeholder="Email for payment receipt" value={checkoutEmail} onChange={(event) => setCheckoutEmail(event.target.value)} />
              <CheckoutButton productKey="guest_scan" email={checkoutEmail.trim()} disabled={!emailLooksValid} className="button button-primary">Continue to secure payment</CheckoutButton>
            </div>
          </section>
        ) : null}

        {result ? <ReportView result={result} isPro={isPro} onReset={resetReview} /> : null}
        {comparison ? <ComparisonReport result={comparison} onReset={resetReview} /> : null}

        {!result && !comparison ? (
          <>
            <div className="workspace-mode-tabs" role="tablist" aria-label="Workspace tool">
              <button type="button" role="tab" aria-selected={mode === "analyze"} onClick={() => { setMode("analyze"); setError(""); }}><FileText size={15} /> Review one contract</button>
              <button type="button" role="tab" aria-selected={mode === "compare"} onClick={() => { setMode("compare"); setError(""); }}><GitCompareArrows size={15} /> Compare versions {!canCompare ? <LockKeyhole size={13} /> : null}</button>
            </div>

            {mode === "analyze" ? (
              <div className="info-banner demo-callout" role="note">
                <span><strong>Explore without an upload.</strong> Open a fictional sample report. It makes no model request and stores nothing.</span>
                <button className="button button-secondary button-small" type="button" onClick={showSyntheticDemo}>View synthetic demo</button>
              </div>
            ) : null}

            {mode === "compare" && !canCompare ? (
              <section className="workspace-card feature-gate">
                <span className="feature-gate-icon"><GitCompareArrows size={22} /></span>
                <h3>Compare versions with Plus, Pro, or Lifetime</h3>
                <p>Compare two contract files, review additions and removals, and identify changes worth discussing. Each comparison uses one full-scan quota unit.</p>
                <div className="button-row" style={{ justifyContent: "center" }}><Link className="button button-primary" href="/#plans">Explore Pro</Link><Link className="button button-secondary" href="/sign-in">Sign in</Link></div>
              </section>
            ) : (
              <section className="workspace-card" aria-label={mode === "analyze" ? "Contract review upload form" : "Contract comparison upload form"}>
                <div className="workspace-form-grid">
                  <div className="form-field">
                    <label htmlFor="contract-type"><span className="field-label">Contract type</span></label>
                    <select className="form-control" id="contract-type" value={contractType} onChange={(event) => setContractType(event.target.value)}>
                      {CONTRACT_TYPES.map((option) => <option value={option} key={option}>{option}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="jurisdiction"><span className="field-label">Governing-law context</span></label>
                    <select className="form-control" id="jurisdiction" value={jurisdiction} onChange={(event) => setJurisdiction(event.target.value)}>
                      {JURISDICTIONS.map((option) => <option value={option} key={option}>{option}</option>)}
                    </select>
                  </div>
                </div>

                {mode === "analyze" ? (
                  <div className="upload-field">
                    <label className="upload-zone" htmlFor="contract-file">
                      <input id="contract-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={updateFile} />
                      {file ? (
                        <span className="file-selected"><FileText size={21} /><span className="file-selected-copy"><strong>{file.name}</strong><span>{formatBytes(file.size)} · PDF or DOCX</span></span></span>
                      ) : (
                        <span><span className="upload-icon"><Upload size={21} /></span><strong>Choose a contract to review</strong><small>Text-based PDF or DOCX · Maximum 4 MiB · Scanned-image OCR is not included</small></span>
                      )}
                    </label>
                    {file ? <button className="button button-quiet button-small upload-clear" type="button" onClick={() => { setFile(null); setError(""); }}> <X size={14} /> Remove selected file</button> : null}
                  </div>
                ) : (
                  <div className="compare-grid">
                    <div className="compare-upload">
                      <label htmlFor="compare-v1">Earlier version</label>
                      <label className="upload-zone" htmlFor="compare-v1"><input id="compare-v1" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => updateCompareFile("v1", event)} />{fileV1 ? <span className="file-selected"><FileText size={19} /><span className="file-selected-copy"><strong>{fileV1.name}</strong><span>{formatBytes(fileV1.size)}</span></span></span> : <span><Upload size={18} /><small>Choose earlier PDF or DOCX</small></span>}</label>
                      {fileV1 ? <button className="button button-quiet button-small upload-clear" type="button" onClick={() => { setFileV1(null); setError(""); }}><X size={14} /> Remove earlier version</button> : null}
                    </div>
                    <div className="compare-upload">
                      <label htmlFor="compare-v2">Updated version</label>
                      <label className="upload-zone" htmlFor="compare-v2"><input id="compare-v2" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => updateCompareFile("v2", event)} />{fileV2 ? <span className="file-selected"><FileText size={19} /><span className="file-selected-copy"><strong>{fileV2.name}</strong><span>{formatBytes(fileV2.size)}</span></span></span> : <span><Upload size={18} /><small>Choose updated PDF or DOCX</small></span>}</label>
                      {fileV2 ? <button className="button button-quiet button-small upload-clear" type="button" onClick={() => { setFileV2(null); setError(""); }}><X size={14} /> Remove updated version</button> : null}
                    </div>
                  </div>
                )}

                <label className="form-consent" htmlFor="review-acknowledgement">
                  <input id="review-acknowledgement" type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
                  <span>I understand this is automated informational issue-spotting, not formal legal advice or approval to sign. I have reviewed the <Link href="/privacy">privacy notice</Link>, understand my file and extracted text are not saved in report storage, and will confirm any important term with a qualified legal practitioner.</span>
                </label>

                {error ? <div className="error-banner workspace-error" role="alert"><AlertCircle size={16} /> {error}</div> : null}
                <div className="workspace-submit-row" aria-busy={pending}>
                  <span className="upload-note"><ShieldCheck size={15} /> Common Nigerian ID and contact patterns are masked before AI processing. Reports expire after 24 hours unless eligible Vault storage is explicitly enabled.</span>
                  <button className="button button-primary" type="button" onClick={() => void (mode === "analyze" ? analyze() : compare())} disabled={pending || !acknowledged || (mode === "analyze" ? !file : !fileV1 || !fileV2)}>
                    {pending ? <><span className="spinner spinner-small" aria-hidden="true" /> {mode === "analyze" ? "Reviewing…" : "Comparing…"}</> : <>{mode === "analyze" ? "Review contract" : "Compare versions"} <ArrowRight size={15} /></>}
                  </button>
                </div>
                {pending ? <p className="workspace-tier-note" role="status" aria-live="polite">{mode === "analyze" ? "Extracting text and requesting AI review. The provider request is time-limited; if it times out, try a smaller document." : "Comparing both versions. The provider request is time-limited; if it times out, try smaller files."}</p> : null}
                {mode === "analyze" && selectedPlan === "free" ? <p className="workspace-tier-note"><Sparkles size={13} /> Free preview analyzes the first 2 pages. For the full document, choose a one-off scan or paid plan.</p> : null}
              </section>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

function ComparisonReport({ result, onReset }: { result: ComparisonResult; onReset: () => void }) {
  const comparison = result.comparison;
  const direction = comparison.riskDirection;
  return (
    <section className="comparison-result-region" aria-labelledby="comparison-title">
      <div className="results-heading">
        <div><span className="eyebrow"><span className="eyebrow-dot" /> Version comparison ready</span><h2 id="comparison-title">What changed between drafts</h2><p>Comparison is informational only. Review each change in both original files.</p></div>
        <button className="button button-secondary button-small" type="button" onClick={onReset}>New comparison</button>
      </div>
      <div className="analysis-panel comparison-report-card">
        <div className="analysis-toolbar"><span className="analysis-toolbar-title">Overall direction</span><span className={`risk-label risk-label-${direction === "IMPROVED" ? "low" : direction === "WORSENED" ? "high" : "moderate"}`}>{direction}</span></div>
        <div className="compare-result">
          <div className="compare-summary"><h3>{comparison.overallSummary}</h3><p><strong>Earlier:</strong> {result.fileNameV1} · {result.pageCountV1}{result.pageCountV1Estimated ? " estimated" : ""} pages</p><p><strong>Updated:</strong> {result.fileNameV2} · {result.pageCountV2}{result.pageCountV2Estimated ? " estimated" : ""} pages</p></div>
          {comparison.changes.length ? comparison.changes.map((change, index) => (
            <article className="compare-change" key={`${change.id}-${index}`}>
              <div className="compare-change-head"><h4>{change.clauseTitle}</h4><span className={`risk-label risk-label-${change.attentionLevel.toLowerCase()}`}>{change.changeType} · {change.attentionLevel}</span></div>
              <div className="compare-quotes"><div className="compare-quote"><strong>Earlier · page {change.pageV1}</strong>{change.oldQuote || "No corresponding wording identified."}</div><div className="compare-quote"><strong>Updated · page {change.pageV2}</strong>{change.newQuote || "No corresponding wording identified."}</div></div>
              <p className="compare-impact"><strong>Potential practical impact to review:</strong> {change.practicalImpact}</p>
            </article>
          )) : <div className="empty-state">No material wording changes were identified in the model comparison. Confirm both originals line by line before relying on this result.</div>}
          {comparison.consistencyWarnings.length ? <div className="compare-summary"><h3>Consistency prompts</h3><ul className="warning-list">{comparison.consistencyWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div> : null}
          <div className="warning-banner"><ShieldCheck size={15} /> An automated comparison can miss changes, context, or formatting differences. It is not legal advice or approval to execute either version.</div>
          <div className="button-row"><button className="button button-secondary button-small" type="button" onClick={onReset}>Start another review</button><Link className="button button-quiet button-small" href="/dashboard">Open dashboard</Link></div>
        </div>
      </div>
    </section>
  );
}
