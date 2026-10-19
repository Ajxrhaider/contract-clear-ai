"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  FileText,
  FolderClock,
  LockKeyhole,
  ShieldCheck,
  Trash2,
  Vault,
} from "lucide-react";
import type { ContractReport } from "@/lib/gemini";
import { CheckoutButton } from "@/components/checkout-button";
import { BillingManagementCard } from "@/components/billing-management-card";
import { TeamManagementCard } from "@/components/team-management-card";
import { ReportView, type AnalysisResult } from "@/components/report-view";
import type { BillingProvider } from "@/lib/billing-catalog";

interface AccountData {
  id: string;
  name: string | null;
  email: string | null;
  plan: "free" | "guest" | "basic" | "standard" | "plus" | "pro" | "lifetime";
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt: string | null;
  planExpiresAt: string | null;
  billingProvider: BillingProvider | null;
  billingProductKey: string | null;
  billingInterval: "monthly" | "annual" | null;
  billingRenewalStatus: string;
  cancelAtPeriodEnd: boolean;
  canCancelPersonalSubscription: boolean;
  scanCreditsRemaining: number;
  scanCreditExpiresAt: string | null;
  teamId: string | null;
  teamRole: "owner" | "member" | null;
  team: { id: string; name: string; seatCount: number; scanQuota: number; scansUsed: number; quotaResetsAt: string | null; planExpiresAt: string | null; status: string } | null;
  contractVaultEnabled: boolean;
  contractVaultConsentAt: string | null;
  contractVaultConsentVersion: string | null;
  vaultAvailable: boolean;
  emailVerified: boolean;
}
interface DashboardReport {
  id: string;
  fileName: string;
  pageCount: number;
  pageCountEstimated: boolean;
  analyzedPageCount: number | null;
  fullScan: boolean | null;
  fileType: "pdf" | "docx" | null;
  verifiedQuoteCount: number;
  unverifiedQuoteCount: number;
  score: number;
  contractType: string;
  jurisdiction: string;
  expireAt: string | null;
  createdAt: string;
}
interface LoadedReport extends DashboardReport {
  report: ContractReport;
}

function tierName(value: string): string {
  if (!value) return "free";
  return value === "lifetime" ? "Lifetime" : value[0].toUpperCase() + value.slice(1);
}

function formatDate(value: string | null): string {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleDateString("en-NG", { dateStyle: "medium" });
}

function remainingTime(value: string | null): string {
  if (!value) return "Saved while Vault is enabled";
  const expiry = new Date(value);
  if (Number.isNaN(expiry.getTime())) return "Temporary report";
  const hours = Math.max(0, Math.ceil((expiry.getTime() - Date.now()) / (60 * 60 * 1000)));
  return `Expires in about ${hours} hour${hours === 1 ? "" : "s"}`;
}

export function DashboardClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status: sessionStatus } = useSession();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [reports, setReports] = useState<DashboardReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [vaultConsent, setVaultConsent] = useState(false);
  const [vaultPending, setVaultPending] = useState(false);
  const [vaultMessage, setVaultMessage] = useState("");
  const [selectedReport, setSelectedReport] = useState<LoadedReport | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const reportId = searchParams.get("reportId");

  const loadDashboard = useCallback(async () => {
    try {
      const [accountResponse, reportsResponse] = await Promise.all([
        fetch("/api/account", { cache: "no-store" }),
        fetch("/api/account/reports", { cache: "no-store" }),
      ]);
      const accountPayload = (await accountResponse.json()) as { user?: AccountData; error?: string };
      const reportsPayload = (await reportsResponse.json()) as { reports?: DashboardReport[]; error?: string };
      if (!accountResponse.ok || !accountPayload.user) throw new Error(accountPayload.error || "Account details could not be loaded.");
      if (!reportsResponse.ok) throw new Error(reportsPayload.error || "Recent reports could not be loaded.");
      setPageError("");
      setAccount(accountPayload.user);
      setReports(reportsPayload.reports ?? []);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Dashboard details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    const timer = window.setTimeout(() => void loadDashboard(), 0);
    return () => window.clearTimeout(timer);
  }, [loadDashboard, sessionStatus]);

  useEffect(() => {
    if (!reportId) return;
    let cancelled = false;
    void fetch(`/api/account/reports/${encodeURIComponent(reportId)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { report?: LoadedReport; error?: string };
        if (!response.ok || !payload.report) throw new Error(payload.error || "The report could not be loaded.");
        if (!cancelled) setSelectedReport(payload.report);
      })
      .catch((error: unknown) => {
        if (!cancelled) setPageError(error instanceof Error ? error.message : "The report could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [reportId]);

  const isEligible = account?.plan === "pro" || account?.plan === "lifetime";
  const activeReport = reportId && selectedReport?.id === reportId ? selectedReport : null;
  const reportIsLoading = Boolean(reportId && !activeReport && !pageError);

  async function changeVault(enabled: boolean) {
    if (!account || vaultPending) return;
    if (enabled && !vaultConsent) {
      setVaultMessage("Review and accept the Vault consent before enabling report history.");
      return;
    }
    setVaultPending(true);
    setVaultMessage("");
    try {
      const response = await fetch("/api/account/vault", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, ...(enabled ? { consent: true } : {}) }),
      });
      const payload = (await response.json()) as { enabled?: boolean; message?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "Vault settings could not be updated.");
      setAccount((current) => current ? { ...current, contractVaultEnabled: Boolean(payload.enabled) } : current);
      setVaultMessage(payload.message || "Vault settings updated.");
      setVaultConsent(false);
      if (!enabled) await loadDashboard();
    } catch (error) {
      setVaultMessage(error instanceof Error ? error.message : "Vault settings could not be updated.");
    } finally {
      setVaultPending(false);
    }
  }

  async function deleteReport() {
    if (!selectedReport || deletePending) return;
    const confirmed = window.confirm(`Delete the saved report for “${selectedReport.fileName}”? This cannot be undone.`);
    if (!confirmed) return;
    setDeletePending(true);
    try {
      const response = await fetch(`/api/account/reports/${encodeURIComponent(selectedReport.id)}`, { method: "DELETE" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "The report could not be deleted.");
      setSelectedReport(null);
      router.replace("/dashboard");
      await loadDashboard();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "The report could not be deleted.");
    } finally {
      setDeletePending(false);
    }
  }

  function openReport(id: string) {
    setPageError("");
    router.push(`/dashboard?reportId=${encodeURIComponent(id)}`);
  }

  if (loading && !account) {
    return <div className="dashboard-page"><div className="container"><div className="loading-card"><span className="spinner" /><strong>Loading your dashboard</strong><p>We’re retrieving your plan and reports. Your files are not stored in the Vault.</p></div></div></div>;
  }

  if (pageError && !account) {
    return <div className="dashboard-page"><div className="container"><div className="error-banner" role="alert"><AlertCircle size={16} /> {pageError}</div><button className="button button-secondary" type="button" onClick={() => void loadDashboard()}>Try again</button></div></div>;
  }

  if (activeReport) {
    const fileType = activeReport.fileType ?? (activeReport.fileName.toLowerCase().endsWith(".docx") ? "docx" : "pdf");
    const analyzedPageCount = activeReport.analyzedPageCount ?? 0;
    const fullScan = activeReport.fullScan ?? false;
    const reportResult: AnalysisResult = {
      reportId: activeReport.id,
      report: activeReport.report,
      fileName: activeReport.fileName,
      fileType,
      pageCount: activeReport.pageCount,
      pageCountEstimated: activeReport.pageCountEstimated,
      analyzedPageCount: analyzedPageCount || activeReport.pageCount,
      lockedPageCount: fullScan ? 0 : Math.max(0, activeReport.pageCount - (analyzedPageCount || 2)),
      fullScan,
      pages: [],
      documentSessionToken: "",
      verification: { verifiedQuoteCount: activeReport.verifiedQuoteCount, unverifiedQuoteCount: activeReport.unverifiedQuoteCount, findings: [] },
      reportExpiresAt: activeReport.expireAt,
      vaultStored: activeReport.expireAt === null,
      coverageLabel: activeReport.fullScan === null || activeReport.analyzedPageCount === null ? "Coverage details not recorded for this report" : undefined,
    };
    return (
      <div className="dashboard-page">
        <div className="container">
          {pageError ? <div className="error-banner" role="alert"><AlertCircle size={15} /> {pageError}</div> : null}
          <div className="saved-report-controls">
            <Link className="button button-quiet button-small" href="/dashboard">← Back to dashboard</Link>
            <button className="button button-danger button-small" type="button" onClick={() => void deleteReport()} disabled={deletePending}><Trash2 size={14} /> {deletePending ? "Deleting…" : "Delete report"}</button>
          </div>
          <ReportView result={reportResult} isPro={isEligible} onReset={() => router.push("/dashboard")} />
        </div>
      </div>
    );
  }

  if (reportIsLoading) {
    return <div className="dashboard-page"><div className="container"><div className="loading-card"><span className="spinner" /><strong>Loading saved report</strong><p>We only store the structured report, not your original file or extracted contract text.</p></div></div></div>;
  }

  const quotaRemaining = account && account.scanQuota >= 0 ? Math.max(0, account.scanQuota - account.scansUsed) : null;
  return (
    <div className="dashboard-page">
      <div className="container">
        <header className="dashboard-heading">
          <div><span className="eyebrow"><span className="eyebrow-dot" /> Account overview</span><h1>Welcome{account?.name ? `, ${account.name.split(" ")[0]}` : " back"}.</h1><p>Manage your plan, recent reports, and optional Vault preference.</p></div>
          <div className="button-row"><Link className="button button-primary button-small" href="/workspace">Review a contract <ArrowRight size={14} /></Link></div>
        </header>

        {pageError ? <div className="error-banner dashboard-error" role="alert"><AlertCircle size={15} /> {pageError}</div> : null}

        <div className="dashboard-grid">
          <div className="dashboard-column">
            <section className="dashboard-card">
              <div className="dashboard-card-heading"><h2>Plan and scan allowance</h2><span>{tierName(account?.plan ?? "free")}</span></div>
              <div className="usage-row">
                <div className="usage-count">{quotaRemaining === null ? "∞" : quotaRemaining}</div>
                <div className="usage-copy"><strong>{quotaRemaining === null ? "Free preview access" : `${quotaRemaining} scan${quotaRemaining === 1 ? "" : "s"} remaining`}</strong><p>{quotaRemaining === null ? "Free reviews cover the first 2 pages per scan. Full-document access is available with a one-off scan or paid plan." : `Used ${account?.scansUsed ?? 0} of ${account?.scanQuota ?? 0} scans this billing period.`}</p></div>
              </div>
              {account?.quotaResetsAt ? <p className="quota-reset"><CalendarClock size={13} /> Quota resets around {formatDate(account.quotaResetsAt)}.</p> : null}
              {account?.planExpiresAt ? <p className="quota-reset"><Clock3 size={13} /> Current plan access through {formatDate(account.planExpiresAt)}.</p> : null}
              {account?.scanCreditsRemaining ? <p className="quota-reset"><FileText size={13} /> {account.scanCreditsRemaining} unused scan credit{account.scanCreditsRemaining === 1 ? "" : "s"}{account.scanCreditExpiresAt ? ` · earliest expiry ${formatDate(account.scanCreditExpiresAt)}` : ""}.</p> : null}
              <div className="dashboard-plan-ctas">
                {account?.email ? <CheckoutButton productKey="guest_scan" email={account.email} className="button button-secondary button-small">Buy one full scan</CheckoutButton> : null}
                {account?.email ? <CheckoutButton productKey="scan_pack_5" className="button button-secondary button-small">Buy 5 scan credits</CheckoutButton> : null}
                <Link className="button button-primary button-small" href="/#plans">Compare plans and billing <ArrowRight size={13} /></Link>
              </div>
              {account?.canCancelPersonalSubscription || account?.billingRenewalStatus !== "none" ? (
                <BillingManagementCard
                  scope="personal"
                  provider={account?.billingProvider ?? null}
                  renewalStatus={account?.billingRenewalStatus ?? "none"}
                  canCancel={Boolean(account?.canCancelPersonalSubscription)}
                  periodEnd={account?.planExpiresAt ?? null}
                  onChanged={() => void loadDashboard()}
                />
              ) : null}
            </section>

            <TeamManagementCard />

            <section className="dashboard-card">
              <div className="dashboard-card-heading"><h2>Recent reports</h2><span>{reports.length} available</span></div>
              <p className="dashboard-section-help">Temporary reports expire after about 24 hours; reports saved with Vault remain until you delete them or turn Vault off. TTL cleanup may happen later than the expiry time.</p>
              {reports.length ? (
                <div className="dashboard-report-list">
                  {reports.map((report) => (
                    <article className="dashboard-report-card" key={report.id}>
                      <span className="report-card-icon"><FileText size={18} /></span>
                      <span className="dashboard-report-copy"><strong>{report.fileName}</strong><span>{report.contractType || "Contract review"} · Priority {report.score}/100 · {remainingTime(report.expireAt)}</span></span>
                      <span className="dashboard-report-actions"><button className="button button-secondary button-small" type="button" onClick={() => openReport(report.id)}>Open</button></span>
                    </article>
                  ))}
                </div>
              ) : <div className="empty-state"><FolderClock size={18} /> No reports are available yet. Start a review; reports remain for 24 hours unless Vault is enabled by you.</div>}
            </section>
          </div>

          <div className="dashboard-column">
            <section className="dashboard-card vault-card" aria-labelledby="vault-title">
              <div className="dashboard-card-heading"><h2 id="vault-title">Report-history Vault</h2><span>{account?.contractVaultEnabled ? "On" : "Off"}</span></div>
              <div className="vault-intro"><span className="feature-icon"><Vault size={19} /></span><p>Vault keeps structured report JSON for future access. The original document and full extracted text are never saved to report storage. Vault is off by default.</p></div>
              {!isEligible ? <div className="info-banner"><LockKeyhole size={15} /> Vault is available to Pro and Lifetime accounts. Reports still expire after 24 hours by default.<br /><Link className="text-link" href="/#plans">Explore eligible plans</Link></div> : null}
              {isEligible && !account?.vaultAvailable && !account?.contractVaultEnabled ? <div className="warning-banner"><AlertCircle size={15} /> Vault is not enabled on this deployment. New reports will continue to expire after 24 hours.</div> : null}
              {isEligible && !account?.vaultAvailable && account?.contractVaultEnabled ? <div className="info-banner"><AlertCircle size={15} /> Vault is disabled for new report storage on this deployment. Existing retained reports remain until you delete them or turn Vault off.</div> : null}
              <label className="vault-consent" htmlFor="vault-consent">
                <input id="vault-consent" type="checkbox" checked={vaultConsent} onChange={(event) => setVaultConsent(event.target.checked)} disabled={!isEligible || (!account?.vaultAvailable && !account?.contractVaultEnabled) || vaultPending} />
                <span>I explicitly consent to retaining future structured contract reports (not original files or extracted text) in my account until I delete them or disable Vault. I understand this is optional and can be turned off later. <Link href="/privacy">Privacy notice</Link>.</span>
              </label>
              <div className="vault-toggle-row">
                <div className="vault-toggle-copy"><strong>Keep future report history</strong><span>{account?.contractVaultEnabled ? "Vault stores eligible new reports until deleted." : "Vault is off; reports expire after 24 hours."}</span></div>
                <button
                  className="switch"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(account?.contractVaultEnabled)}
                  aria-label={account?.contractVaultEnabled ? "Turn Vault off" : "Turn Vault on"}
                  disabled={!isEligible || (!account?.vaultAvailable && !account?.contractVaultEnabled) || vaultPending}
                  onClick={() => void changeVault(!account?.contractVaultEnabled)}
                />
              </div>
              {vaultMessage ? <div className={vaultMessage.toLowerCase().includes("could not") || vaultMessage.toLowerCase().includes("required") || vaultMessage.toLowerCase().includes("not enabled") ? "warning-banner" : "success-banner"} role="status">{vaultMessage}</div> : null}
              <p>Turning Vault off immediately deletes reports that were retained indefinitely. Earlier temporary reports continue to expire on their original schedule. Vault does not store original uploads.</p>
              {vaultPending ? <div className="vault-pending"><span className="spinner spinner-small" /> Updating your storage preference…</div> : null}
              {account?.contractVaultConsentAt ? <p className="vault-consent-record">Most recent Vault consent recorded {new Date(account.contractVaultConsentAt).toLocaleDateString("en-NG", { dateStyle: "medium" })}{account.contractVaultConsentVersion ? ` · notice ${account.contractVaultConsentVersion}` : ""}.</p> : null}
            </section>

            <section className="dashboard-card dashboard-security-card">
              <div className="dashboard-card-heading"><h2>Privacy and report retention</h2><span><ShieldCheck size={13} /> By default</span></div>
              <ul className="dashboard-security-list">
                <li><CheckCircle2 size={14} /> No original PDF/DOCX files stored in reports</li>
                <li><CheckCircle2 size={14} /> Extracted source text not saved for Q&amp;A</li>
                <li><CheckCircle2 size={14} /> Common Nigerian PII patterns are masked before AI calls</li>
                <li><CheckCircle2 size={14} /> Temporary structured reports expire after 24 hours</li>
              </ul>
              <Link className="text-link" href="/privacy">Read privacy and deletion details <ArrowRight size={13} /></Link>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
