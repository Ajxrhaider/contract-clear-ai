"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getProviders, signIn } from "next-auth/react";
import { ArrowRight, Check, LockKeyhole, ShieldCheck } from "lucide-react";

function safeCallback(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /%2f|%5c/i.test(value)) return "/dashboard";
  try {
    const destination = new URL(value, "https://contractclear.invalid");
    if (destination.origin !== "https://contractclear.invalid") return "/dashboard";
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return "/dashboard";
  }
}

function AuthAside({ register = false }: { register?: boolean }) {
  return (
    <aside className="auth-aside">
      <span className="eyebrow"><span className="eyebrow-dot" /> {register ? "A clearer way to review" : "Welcome back"}</span>
      <h1>{register ? "Make room for clearer decisions." : "Pick up where clarity starts."}</h1>
      <p>
        {register
          ? "Create a ContractClear AI account to track your plan, review reports, and choose what to keep in your optional Vault."
          : "Sign in to review your plan, access saved reports, or continue a contract review."}
      </p>
      <ul className="auth-aside-list">
        <li><Check size={16} /> Source-page quotes checked for accuracy</li>
        <li><Check size={16} /> Common Nigerian PII masked before AI processing</li>
        <li><Check size={16} /> Your original file is not saved to report storage</li>
      </ul>
      <p className="auth-aside-footnote"><ShieldCheck size={14} /> Informational assistance only; not formal legal advice.</p>
    </aside>
  );
}

export function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = useMemo(() => safeCallback(searchParams.get("callbackUrl")), [searchParams]);
  const [providers, setProviders] = useState<Record<string, { id: string; name: string }> | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void getProviders().then((available) => {
      if (active) setProviders(available as Record<string, { id: string; name: string }> | null);
    }).catch(() => {
      if (active) setProviders({});
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
        callbackUrl,
      });
      if (!result || result.error) {
        setError("Sign-in failed. Check your details and confirm your email address is verified.");
        setPending(false);
        return;
      }
      router.push(result.url || callbackUrl);
      router.refresh();
    } catch {
      setError("Sign-in is temporarily unavailable. Please try again.");
      setPending(false);
    }
  }

  async function resendVerification() {
    setResendPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setError(result.error || "The verification email could not be requested.");
        return;
      }
      setNotice(result.message || "If the account needs verification, a new link will be sent shortly.");
    } catch {
      setError("The verification request could not be sent. Check your connection and try again.");
    } finally {
      setResendPending(false);
    }
  }

  return (
    <div className="auth-page">
      <AuthAside />
      <section className="auth-form-side">
        <div className="auth-card">
          <h2>Sign in</h2>
          <p>Use your verified email and password, or continue with Google.</p>
          {error ? <div className="error-banner" role="alert">{error}</div> : null}
          {providers?.google ? (
            <button className="oauth-button" type="button" onClick={() => void signIn("google", { callbackUrl })}>
              <span className="google-g" aria-hidden="true">G</span> Continue with Google
            </button>
          ) : null}
          {providers?.google ? <div className="auth-divider">or use email</div> : null}
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <div className="form-field">
              <label htmlFor="signin-email">Email address</label>
              <input className="form-control" id="signin-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
            </div>
            <div className="form-field">
              <label htmlFor="signin-password">Password</label>
              <input className="form-control" id="signin-password" type="password" autoComplete="current-password" required maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} />
              <small>Credentials accounts must verify their email before signing in.</small>
            </div>
            <button className="button button-primary" type="submit" disabled={pending}>
              {pending ? "Signing in…" : "Sign in securely"} {!pending ? <ArrowRight size={15} /> : null}
            </button>
          </form>
          {notice ? <div className="info-banner" role="status" aria-live="polite">{notice}</div> : null}
          {email.trim() ? <button className="button button-quiet button-small auth-resend" type="button" onClick={() => void resendVerification()} disabled={pending || resendPending}>{resendPending ? "Requesting a new link…" : "Resend verification email"}</button> : null}
          <p className="auth-switch">New to ContractClear AI? <Link href={`/register?callbackUrl=${encodeURIComponent(callbackUrl)}`}>Create an account</Link></p>
          <p className="auth-legal"><LockKeyhole size={12} /> Your account data is protected by secure session cookies.</p>
        </div>
      </section>
    </div>
  );
}

export function RegisterForm() {
  const searchParams = useSearchParams();
  const callbackUrl = useMemo(() => safeCallback(searchParams.get("callbackUrl")), [searchParams]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email: email.trim(), password }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setError(result.error || "Account creation could not be completed.");
        setPending(false);
        return;
      }
      setSent(true);
    } catch {
      setError("Account creation is temporarily unavailable. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function resendVerification() {
    setResendPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setError(result.error || "The verification email could not be requested.");
        return;
      }
      setNotice(result.message || "If the account needs verification, a new link will be sent shortly.");
    } catch {
      setError("The verification request could not be sent. Check your connection and try again.");
    } finally {
      setResendPending(false);
    }
  }

  if (sent) {
    return (
      <div className="auth-page">
        <AuthAside register />
        <section className="auth-form-side">
          <div className="auth-card">
            <span className="feature-icon"><ShieldCheck size={21} /></span>
            <h2>Check your inbox</h2>
            <p>If the address can be registered, a one-time verification link has been sent. Open it to verify your email, then sign in.</p>
            <div className="info-banner"><LockKeyhole size={15} /> The verification link expires after 24 hours and is used only once.</div>
            {error ? <div className="error-banner" role="alert">{error}</div> : null}
            {notice ? <div className="info-banner" role="status" aria-live="polite">{notice}</div> : null}
            <button className="button button-secondary" type="button" onClick={() => void resendVerification()} disabled={resendPending}>{resendPending ? "Requesting a new link…" : "Resend verification email"}</button>
            <p className="auth-switch"><Link href={`/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`}>Go to sign in</Link></p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <AuthAside register />
      <section className="auth-form-side">
        <div className="auth-card">
          <h2>Create your account</h2>
          <p>We’ll send a verification link before you can sign in.</p>
          {error ? <div className="error-banner" role="alert">{error}</div> : null}
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <div className="form-field">
              <label htmlFor="register-name">Your name</label>
              <input className="form-control" id="register-name" autoComplete="name" required minLength={1} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="form-field">
              <label htmlFor="register-email">Email address</label>
              <input className="form-control" id="register-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
            </div>
            <div className="form-field">
              <label htmlFor="register-password">Password</label>
              <input className="form-control" id="register-password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} />
              <small>Use at least 12 characters. Passwords are processed with bcrypt.</small>
            </div>
            <button className="button button-primary" type="submit" disabled={pending}>
              {pending ? "Creating account…" : "Create account"} {!pending ? <ArrowRight size={15} /> : null}
            </button>
          </form>
          <p className="auth-switch">Already registered? <Link href={`/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`}>Sign in</Link></p>
          <p className="auth-legal">By creating an account, you agree to the <Link href="/terms">Terms</Link> and acknowledge the <Link href="/privacy">Privacy Notice</Link>.</p>
        </div>
      </section>
    </div>
  );
}
