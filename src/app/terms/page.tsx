import Link from "next/link";

export const metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <div className="legal-page">
      <div className="narrow-container">
        <article className="legal-document">
          <span className="eyebrow"><span className="eyebrow-dot" /> Hizaki Labs · ContractClear AI</span>
          <h1>Terms of use</h1>
          <p className="legal-updated">Last updated: 19 October 2026</p>
          <div className="legal-callout"><strong>Important:</strong> ContractClear AI provides automated contract explanations and issue-spotting for information only. It is not formal legal advice, a legal opinion, a determination that a clause is enforceable, or approval to sign. Consult a qualified legal practitioner before entering a binding agreement.</div>

          <h2>1. The service</h2>
          <p>ContractClear AI is an informational contract-understanding tool operated as a Hizaki Labs product. It can summarize terms, identify potential questions, extract obligations, compare versions, and answer questions against text you upload. The service is not a law firm and does not create an attorney-client relationship, provide representation, or replace independent professional advice.</p>

          <h2>2. Not legal advice or signing approval</h2>
          <p>AI-generated content can be incomplete, inaccurate, out of date, or affected by missing context, formatting, extraction errors, or model limitations. A review-priority score is a product screening cue only; it is not an enforceability rating, a prediction of legal outcome, or a declaration that a contract is safe. A missing issue does not mean a document is complete or appropriate. Do not rely on the service alone to negotiate, sign, terminate, or enforce an agreement.</p>
          <p>Always check quotations, dates, figures, parties, and obligations against the original contract. Obtain advice from a qualified legal practitioner familiar with the relevant facts and jurisdiction before acting on a binding agreement. FCT and other tenancy prompts are screening cues; whether a notice period, remedy, or statutory rule applies depends on current law and the specific facts.</p>

          <h2>3. Your responsibilities</h2>
          <ul>
            <li>Upload only a document you are authorized to share and process. You remain responsible for obtaining any permissions required from other parties.</li>
            <li>Review AI output against the source and do not treat unverified quotations as accurate.</li>
            <li>Do not use the service to make unlawful decisions, mislead another party, bypass access restrictions, or upload malware.</li>
            <li>Keep your account credentials secure and promptly report suspected unauthorized access through Hizaki Labs' official contact channel.</li>
            <li>Do not attempt to disrupt the service, probe other users' reports, or circumvent plan quotas or security controls.</li>
          </ul>

          <h2>4. Files, reports, and retention</h2>
          <p>Supported uploads are text-based PDF and DOCX files subject to configured size and page limits. Scanned-image PDF OCR is not included. Original uploaded files and full extracted text are not saved in report storage. Structured reports expire after about 24 hours by default; database TTL cleanup is asynchronous and may occur later.</p>
          <p>Report-history Vault is off by default. It is available only when enabled by the service operator for an eligible Pro/Lifetime account and after you provide explicit affirmative consent. Vault retains structured report data only—not original files or full extracted source text. You may turn Vault off or delete an available individual report. Turning Vault off deletes indefinitely retained Vault reports. The Privacy Notice explains the current retention design.</p>

          <h2>5. Plans and payments</h2>
          <p>The product may offer a free preview, a one-off scan, monthly Basic or Pro subscriptions, and a Lifetime option. Displayed plan prices are currently in Nigerian naira and may change prospectively. The one-off scan and Lifetime option are one-time payments; Basic and Pro are recurring monthly payments unless the checkout flow states otherwise. Lifetime is available only to an authenticated user with an active Pro subscription, and the server verifies eligibility before checkout and entitlement. The server, not the browser, determines applicable amounts and plan entitlements. Paystack processes payment transactions and may apply its own terms.</p>
          <p>Paid scan limits, feature access, and billing-period resets are enforced by the service. A payment return page is not proof of payment: the service verifies the transaction and processes signed payment notifications before granting the relevant entitlement. Do not share a payment reference as though it were a password.</p>
          <p>For recurring billing changes or a cancellation request, use the support contact published through Hizaki Labs' official channels; Paystack may also provide applicable subscription controls. The effective date of a cancellation, continued access, and any refund are subject to the policy presented at purchase, the payment provider's process, and any rights that apply under governing law. The operator should publish the cancellation and refund process before accepting production payments.</p>

          <h2>6. Accounts and eligibility</h2>
          <p>Some features require an account. Email/password accounts must verify their email address. You are responsible for keeping account information accurate and protecting account access. The service may suspend or restrict access to address abuse, security risks, non-payment, or a material breach of these Terms, subject to applicable law.</p>

          <h2>7. Third-party providers and availability</h2>
          <p>The application may rely on hosting, database, AI, email, authentication, and payment providers configured by the operator. Those providers may have separate terms and privacy practices. The service can be unavailable, delayed, or changed as providers, capacity, or security conditions evolve. No uninterrupted or error-free operation is promised.</p>

          <h2>8. Intellectual property</h2>
          <p>You retain your rights in a contract you upload. You grant the service the limited permission to receive and process the document as needed to provide the review you request. Hizaki Labs and its licensors retain rights in the service, software, and branding. You may download and use your generated report for personal or business review; the report remains informational and should not be represented as legal advice or an independent professional opinion.</p>

          <h2>9. Liability and warranties</h2>
          <p>To the extent permitted by applicable law, the service is provided on an “as available” basis and without a guarantee that the output is accurate, complete, current, suitable for a particular decision, or legally effective. Nothing in these Terms excludes a right or liability that cannot lawfully be excluded. Subject to that limit, Hizaki Labs is not responsible for a decision made solely on an automated report, a missed or misread clause, or a loss caused by failure to verify the output with the source and a qualified professional.</p>

          <h2>10. Changes and termination</h2>
          <p>Features, plans, prices, or these Terms may change. Material updates will be reflected on this page with a revised date. You may stop using the service at any time. To close an account or request deletion, contact Hizaki Labs through its official channel. Some payment, security, or transaction records may need to remain for limited operational or legal purposes; see the Privacy Notice.</p>

          <h2>11. Governing law and legal review</h2>
          <p>These Terms are intended for a service offered by Hizaki Labs to users in Nigeria and elsewhere. The applicable law, forum, and any consumer rights depend on the facts and governing rules; obtain qualified advice if a dispute arises. These Terms should be reviewed and finalized by counsel for the operator before public production use. They do not assert legal compliance or establish the legal status of a particular contract.</p>

          <p><Link className="text-link" href="/privacy">Read the Privacy Notice <span aria-hidden="true">→</span></Link></p>
        </article>
      </div>
    </div>
  );
}
