import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpenCheck,
  Check,
  FileText,
  Fingerprint,
  GitCompareArrows,
  LockKeyhole,
  MessageCircleQuestion,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { PricingSection } from "@/components/pricing-section";
import { getCurrentUser } from "@/lib/api-auth";

const features = [
  {
    icon: <BookOpenCheck size={20} aria-hidden="true" />,
    title: "Plain-language understanding",
    description: "Turn dense clauses into clearer explanations, obligations, and dates—without pretending a model is your lawyer.",
  },
  {
    icon: <Scale size={20} aria-hidden="true" />,
    title: "Issue spotting, not verdicts",
    description: "Surface terms to discuss, missing protections, and inconsistent details. Findings are prioritized for review, not legal conclusions.",
  },
  {
    icon: <Fingerprint size={20} aria-hidden="true" />,
    title: "Privacy-first processing",
    description: "Common Nigerian ID and contact patterns are masked before AI processing. Original files and extracted text are not kept in report storage.",
  },
];

export default async function HomePage() {
  const lifetimeEligible = await getCurrentUser()
    .then((user) => user?.plan === "pro" && Boolean(user.planExpiresAt))
    .catch(() => false);

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="pill"><span className="eyebrow-dot" /> Built for clearer contract decisions</span>
            <h1>Know what you’re agreeing to<span>.</span></h1>
            <p>
              Understand the fine print, spot questions worth raising, and keep key obligations in view—before you sign.
              Made for Nigerian freelancers, businesses, remote workers, and tenants.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary button-large" href="/workspace">
                Review a contract <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link className="button button-secondary button-large" href="#how-it-works">
                See how it works
              </Link>
            </div>
            <div className="hero-trust" aria-label="Product highlights">
              <span><ShieldCheck size={15} aria-hidden="true" /> Common Nigerian PII masked</span>
              <span><FileText size={15} aria-hidden="true" /> PDF and DOCX</span>
              <span><LockKeyhole size={15} aria-hidden="true" /> No raw-file vault by default</span>
            </div>
          </div>
          <div className="hero-art" role="img" aria-label="Illustration of a reviewed contract with a clause flagged for discussion">
            <div className="hero-glow" />
            <div className="document-visual" aria-hidden="true">
              <div className="doc-top">
                <span className="doc-label"><FileText size={14} /> Contract review</span>
                <span className="doc-chip">KEY TERMS</span>
              </div>
              <div className="doc-title-line" />
              <div className="doc-sub-line" />
              <div className="doc-lines">
                {Array.from({ length: 13 }, (_, index) => <span className="doc-line" key={index} />)}
              </div>
              <div className="doc-alert">
                <span className="doc-alert-icon"><Scale size={15} /></span>
                <span><strong>Worth a closer look</strong><small>Liability language may deserve a conversation.</small></span>
              </div>
              <div className="doc-score">
                <span className="doc-score-ring"><span>68</span></span>
                <span className="doc-score-text"><strong>Review priority</strong><small>Informational, not a verdict</small></span>
              </div>
            </div>
            <span className="hero-stamp"><BadgeCheck size={14} /> Hizaki Labs</span>
          </div>
        </div>
      </section>

      <div className="trust-strip" aria-label="Product safeguards">
        <span><Check size={15} /> Verbatim quotes checked against source pages</span>
        <span><Check size={15} /> Reports expire after 24 hours by default</span>
        <span><Check size={15} /> Full-document plans enforced on the server</span>
      </div>

      <section className="section" id="benefits">
        <div className="container">
          <div className="section-heading">
            <span className="eyebrow"><span className="eyebrow-dot" /> Less guesswork, more clarity</span>
            <h2>Understand the terms. Decide what to ask next.</h2>
            <p>ContractClear AI helps you review the words on the page—while keeping the boundary between helpful information and legal advice clear.</p>
          </div>
          <div className="feature-grid">
            {features.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <span className="feature-icon">{feature.icon}</span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-tint" id="how-it-works">
        <div className="container">
          <div className="section-heading">
            <span className="eyebrow"><span className="eyebrow-dot" /> A simple review flow</span>
            <h2>From upload to a better conversation.</h2>
            <p>Your document stays the source of truth. Every observation should point back to its wording and page.</p>
          </div>
          <div className="steps-grid">
            <article className="step-card">
              <span className="step-number">01</span>
              <h3>Upload and set context</h3>
              <p>Choose a contract type and governing-law context, then add a text-based PDF or DOCX. Free scans analyze the first two pages.</p>
            </article>
            <article className="step-card">
              <span className="step-number">02</span>
              <h3>Review clear findings</h3>
              <p>Read a plain-English summary, obligations, clause notes, and missing-term prompts with source-page references.</p>
            </article>
            <article className="step-card">
              <span className="step-number">03</span>
              <h3>Discuss with a professional</h3>
              <p>Download an informational report or use Plus and above to compare versions. Pro tools add grounded contract Q&amp;A and optional Vault.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="audience-title">
        <div className="container">
          <div className="audience-banner">
            <div>
              <span className="eyebrow" style={{ color: "#cfe8d7" }}><span className="eyebrow-dot" /> Local context, careful boundaries</span>
              <h2 id="audience-title">Built for agreements that shape work and home.</h2>
              <p>Screen employment, freelance, service, loan, partnership, and tenancy agreements. Nigeria, Lagos, and FCT options are available; final legal interpretation belongs with a qualified practitioner.</p>
            </div>
            <Link className="button" href="/workspace">Start a review <ArrowUpRight size={16} /></Link>
          </div>
        </div>
      </section>

      <PricingSection lifetimeEligible={lifetimeEligible} />

      <section className="section" id="privacy">
        <div className="container feature-grid">
          <article className="feature-card">
            <span className="feature-icon"><LockKeyhole size={20} aria-hidden="true" /></span>
            <h3>Privacy by default</h3>
            <p>The original upload and full extracted text are not saved in report storage. Temporary structured reports expire after 24 hours. Pro Vault stores report JSON only when enabled.</p>
            <Link className="text-link" href="/privacy">Read the privacy notice <ArrowRight size={14} /></Link>
          </article>
          <article className="feature-card">
            <span className="feature-icon"><GitCompareArrows size={20} aria-hidden="true" /></span>
            <h3>See what changed</h3>
            <p>Plus, Pro, and Lifetime users can compare two document versions, then review added, removed, and modified language side by side.</p>
            <Link className="text-link" href="/workspace?mode=compare">Compare versions <ArrowRight size={14} /></Link>
          </article>
          <article className="feature-card">
            <span className="feature-icon"><MessageCircleQuestion size={20} aria-hidden="true" /></span>
            <h3>Ask the uploaded contract</h3>
            <p>Pro Q&amp;A stays grounded in the pages you just uploaded. If the answer is not stated, it should say so—not guess.</p>
            <Link className="text-link" href="/workspace">Explore the workspace <ArrowRight size={14} /></Link>
          </article>
        </div>
      </section>
    </>
  );
}
