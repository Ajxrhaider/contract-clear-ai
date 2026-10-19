"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { BadgeCheck, CircleAlert, LoaderCircle, Users } from "lucide-react";

export function TeamInvitationAcceptClient() {
  const { status } = useSession();
  const [token, setToken] = useState("");
  const [state, setState] = useState<"loading" | "sign-in" | "accepting" | "accepted" | "error">("loading");
  const [message, setMessage] = useState("");
  const [teamName, setTeamName] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      let saved = "";
      try {
        const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
        if (/^[a-f\d]{64}$/i.test(fromHash)) {
          saved = fromHash;
          sessionStorage.setItem("ccai.teamInvitationToken", fromHash);
          history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
        } else {
          const existing = sessionStorage.getItem("ccai.teamInvitationToken") ?? "";
          if (/^[a-f\d]{64}$/i.test(existing)) saved = existing;
        }
      } catch {
        saved = "";
      }
      setToken(saved);
      if (!saved) {
        setState("error");
        setMessage("The invitation link is missing or invalid. Ask the team owner to send a new invitation.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!token || status === "loading" || state === "error" || state === "accepted" || state === "accepting") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (status === "unauthenticated") {
        setState("sign-in");
        return;
      }
      setState("accepting");
      void fetch("/api/team/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }).then(async (response) => {
        const payload = (await response.json()) as { teamName?: string; error?: string };
        if (!response.ok) throw new Error(payload.error || "The team invitation could not be accepted.");
        if (!cancelled) {
          setTeamName(payload.teamName ?? "your team");
          setState("accepted");
          try { sessionStorage.removeItem("ccai.teamInvitationToken"); } catch { /* Storage is optional. */ }
        }
      }).catch((error: unknown) => {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "The invitation could not be accepted.");
          setState("error");
        }
      });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [status, token, state]);

  return (
    <div className="payment-page">
      <section className="payment-card" aria-live="polite">
        {state === "loading" || state === "accepting" ? (
          <>
            <span className="payment-card-icon"><LoaderCircle className="spin-icon" size={23} /></span>
            <h1>{state === "accepting" ? "Joining your team" : "Loading invitation"}</h1>
            <p>We’re checking the invitation and the email address on your signed-in account.</p>
          </>
        ) : state === "accepted" ? (
          <>
            <span className="payment-card-icon"><BadgeCheck size={24} /></span>
            <h1>You’re on the team</h1>
            <p>Your account has joined {teamName}. Shared team scans are managed by the team’s paid seat plan.</p>
            <Link className="button button-primary" href="/dashboard">Open dashboard</Link>
          </>
        ) : state === "sign-in" ? (
          <>
            <span className="payment-card-icon"><Users size={24} /></span>
            <h1>Sign in to accept</h1>
            <p>Use the email address that received the invitation. The invitation token is kept in this browser while you sign in.</p>
            <div className="button-row" style={{ justifyContent: "center" }}>
              <Link className="button button-primary" href={`/sign-in?callbackUrl=${encodeURIComponent("/team/accept")}`}>Sign in</Link>
              <Link className="button button-secondary" href={`/register?callbackUrl=${encodeURIComponent("/team/accept")}`}>Create account</Link>
            </div>
          </>
        ) : (
          <>
            <span className="payment-card-icon payment-icon-warning"><CircleAlert size={24} /></span>
            <h1>Invitation unavailable</h1>
            <p>{message || "Ask the team owner to send a new invitation."}</p>
            <Link className="button button-primary" href="/dashboard">Go to dashboard</Link>
          </>
        )}
      </section>
    </div>
  );
}
