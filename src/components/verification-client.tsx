"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, CircleAlert, MailCheck, ShieldCheck } from "lucide-react";

export function VerificationClient() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "invalid" | "sending" | "verified" | "error">("loading");
  const [message, setMessage] = useState("Preparing your secure verification link…");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const value = fragment.get("token") || "";
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      if (/^[a-f0-9]{64}$/i.test(value)) {
        setToken(value);
        setStatus("ready");
        setMessage("Select the button below when you are ready to verify this email address.");
      } else {
        setStatus("invalid");
        setMessage("This verification link is invalid or has expired. You can return to sign in or contact support for help.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function verify() {
    if (!token || status === "sending") return;
    setStatus("sending");
    setMessage("Verifying your email address…");
    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setStatus("error");
        setMessage(result.error || "Email verification could not be completed. Request a new link and try again.");
        return;
      }
      setStatus("verified");
      setMessage(result.message || "Your email is verified. You can now sign in.");
      setToken("");
    } catch {
      setStatus("error");
      setMessage("Email verification is temporarily unavailable. Please try again.");
    }
  }

  const succeeded = status === "verified";
  const failed = status === "invalid" || status === "error";

  return (
    <div className="simple-status-page">
      <section className="simple-status-card" aria-live="polite">
        <span className={`simple-status-icon${failed ? " status-warning" : ""}`}>
          {succeeded ? <BadgeCheck size={25} /> : failed ? <CircleAlert size={25} /> : <MailCheck size={25} />}
        </span>
        <span className="eyebrow"><span className="eyebrow-dot" /> HIZAKI LABS · CONTRACTCLEAR AI</span>
        <h1>{succeeded ? "Email verified" : failed ? "Link needs attention" : "Verify your email"}</h1>
        <p>{message}</p>
        {status === "ready" || status === "error" ? (
          <button className="button button-primary" type="button" onClick={() => void verify()} disabled={!token}>
            {status === "error" ? "Try verification again" : "Verify email address"}
          </button>
        ) : null}
        {status === "sending" ? <button className="button button-primary" type="button" disabled>Verifying…</button> : null}
        {succeeded ? <Link className="button button-primary" href="/sign-in">Continue to sign in</Link> : null}
        {failed ? <Link className="button button-secondary" href="/sign-in">Return to sign in</Link> : null}
        <p className="status-privacy"><ShieldCheck size={14} /> This one-time token is sent only after you select Verify.</p>
      </section>
    </div>
  );
}
