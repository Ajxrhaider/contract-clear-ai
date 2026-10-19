import Link from "next/link";

export const metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <div className="narrow-container">
        <article className="legal-document">
          <span className="eyebrow"><span className="eyebrow-dot" /> Hizaki Labs · ContractClear AI</span>
          <h1>Privacy notice</h1>
          <p className="legal-updated">Last updated: 19 October 2026</p>
          <div className="legal-callout"><strong>Short version:</strong> ContractClear AI processes the contract you choose to upload to create an informational report. The original PDF/DOCX and full extracted source text are not saved in report storage. Structured reports expire after about 24 hours unless you are eligible for Vault and explicitly switch it on. Vault never stores the original file or extracted source text.</div>

          <h2>1. Who operates the service</h2>
          <p>ContractClear AI is a Hizaki Labs product. This notice describes how the service is designed to handle account, payment, document, and report information. The service operator should publish its current legal-entity and privacy-contact details through its official channels. Questions or data requests can be directed to Hizaki Labs using the official contact channel through which you obtained the service.</p>

          <h2>2. Information we process</h2>
          <ul>
            <li><strong>Account information:</strong> name, email address, authentication provider details, verification status, plan, and scan-usage state. Passwords for email/password accounts are stored as bcrypt hashes, not readable passwords.</li>
            <li><strong>Contract content during a review:</strong> the PDF/DOCX you select is received for extraction and analysis. Extracted text and page excerpts are held temporarily in the active request and may remain in your browser for the current review and grounded Q&amp;A session. They are not written to report storage.</li>
            <li><strong>Structured report information:</strong> report summary, metadata, obligations, issue-spotting prompts, source quotations, and priority cues. Temporary reports are stored for about 24 hours. MongoDB TTL deletion is asynchronous, so deletion may happen after that time.</li>
            <li><strong>Vault information:</strong> when Vault is enabled by an eligible Pro/Lifetime user and the service operator has enabled Vault, new structured reports can be kept until the user deletes them or turns Vault off. The original file and full extracted text are not retained in Vault.</li>
            <li><strong>Payment information:</strong> plan tier, amount, transaction reference, subscription state, and limited customer information needed to verify payment and provide plan access. Paystack processes the payment. ContractClear AI does not request or store your full card number or card security code.</li>
            <li><strong>Operational information:</strong> security and error events, request timing, and coarse network information used for rate limiting and service protection. The application is designed not to log contract text, raw uploaded files, PII token mappings, passwords, or payment secrets.</li>
          </ul>

          <h2>3. How document review works</h2>
          <p>The service extracts selectable text from supported PDF and DOCX files. Image-only/scanned PDFs are not OCR-processed. Common Nigerian identity/contact patterns—such as NIN/BVN-like numbers, account numbers, mobile numbers, and email addresses—are masked before text is sent to a configured AI provider. This is a data-minimization measure, not a guarantee that every identifier or sensitive detail will be detected.</p>
          <p>When you opt in to Vault, the account stores the preference, a consent timestamp, and the notice-version identifier alongside the setting. Turning Vault off removes report history; the consent record remains as account preference history unless the account itself is deleted, subject to applicable operational retention.</p>
          <p>When you use Pro grounded Q&amp;A, the analyzed page text is supplied from the active browser session with a signed, time-limited token. Chat questions and answers are not saved as report history by this service. If you reload or close the review, you may need to upload the document again to begin a new grounded session.</p>

          <h2>4. Why information is processed</h2>
          <p>Information is processed to create and display a requested report, manage authentication and email verification, enforce scan quotas, provide optional comparison and Q&amp;A tools, take and verify payments, protect the service against abuse, and respond to support or security issues. The legal basis and any notices required for a particular deployment should be confirmed by the service operator with qualified privacy counsel and reflected in its operating records.</p>

          <h2>5. Service providers and disclosures</h2>
          <p>Depending on the features configured by the operator, information may be processed by MongoDB hosting for account and structured-report storage; Vercel or another hosting provider for application delivery; Google Gemini or DeepSeek for AI analysis; Paystack for payments; Resend for verification email; and Google for OAuth sign-in. A provider is used only when the corresponding feature and credentials are configured. Providers may process data in locations outside Nigeria. Review the relevant provider notices and terms for their own handling, retention, and international-transfer practices.</p>
          <p>We may also disclose information if required by valid legal process, to protect users or the service, or as part of a business transfer, subject to applicable obligations. We do not sell uploaded contract content or report data.</p>

          <h2>6. Retention and deletion</h2>
          <ul>
            <li>Original PDF/DOCX files and full extracted text are not persisted in report storage by the review APIs.</li>
            <li>Structured reports are temporary by default and scheduled to expire after about 24 hours. Database TTL cleanup is asynchronous and is not an exact-time deletion guarantee.</li>
            <li>Vault is off by default. It requires an eligible Pro/Lifetime account, the service-level Vault switch, and your explicit affirmative consent. Turning Vault off deletes indefinitely retained Vault reports; other temporary reports retain their original expiry schedule.</li>
            <li>If you lose plan eligibility, Vault is turned off and previously retained reports are returned to a temporary expiry schedule. If the operator disables the Vault feature, no new reports are saved; existing Vault reports remain until you delete them or turn Vault off in your account, unless another retention rule applies.</li>
            <li>Authentication, payment, and security records may be retained as needed to operate the account, prevent fraud, resolve disputes, and meet applicable obligations. Their retention periods should be set and reviewed by the service operator.</li>
          </ul>
          <p>You can delete an individual report from your dashboard while it remains available. Account deletion and broader data-subject requests should be sent to Hizaki Labs through its official contact channel. Some payment or security records may need to be retained for limited operational or legal reasons; the operator should explain any applicable exception when responding.</p>

          <h2>7. Your choices and rights</h2>
          <p>You can choose not to upload a document, use the free two-page preview, avoid optional account features, and leave Vault off. If Vault is available, you can explicitly consent to future report retention and later turn it off. You may request access to, correction of, or deletion of account information and ask questions about processing through the official Hizaki Labs contact channel. The process and any applicable rights depend on the facts and governing law; this notice does not certify that the service satisfies a particular statutory requirement.</p>

          <h2>8. Security and limits</h2>
          <p>The service uses authentication, server-side entitlement checks, signed temporary document-session tokens, input validation, rate limits, and PII masking. No internet service or automated detection is risk-free. Do not upload material you are not authorized to share. Consider redacting especially sensitive information that is not needed for the review. The service does not promise that every identifier will be masked or every security risk eliminated.</p>

          <h2>9. Cookies and browser storage</h2>
          <p>Authentication uses session cookies managed by Auth.js. The application may use browser session storage for a pending payment reference and local review state. The current product build does not add advertising cookies or third-party analytics by default. You can clear browser storage, but doing so may remove a pending payment reference or an active Q&amp;A session.</p>

          <h2>10. Children and changes</h2>
          <p>The service is intended for adults managing work, business, or tenancy agreements and is not designed for children. We may update this notice when product features, providers, or applicable requirements change. The revised date above indicates when the notice was most recently updated.</p>

          <h2>11. Legal review</h2>
          <p>This notice describes the current product design and is not a statement that ContractClear AI or Hizaki Labs complies with the Nigeria Data Protection Act, NDPC requirements, or any other privacy law. The service operator should complete a deployment-specific privacy and legal review, designate its data-protection contacts, define request and deletion procedures, and confirm vendor terms before public production use.</p>

          <p><Link className="text-link" href="/terms">Read the Terms of Use <span aria-hidden="true">→</span></Link></p>
        </article>
      </div>
    </div>
  );
}
