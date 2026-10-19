"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CalendarClock, LoaderCircle, Mail, UserMinus, Users } from "lucide-react";
import { BillingManagementCard } from "@/components/billing-management-card";
import type { BillingProvider } from "@/lib/billing-catalog";

interface TeamMember {
  id: string;
  name: string | null;
  email: string | null;
  isOwner: boolean;
}
interface TeamInvitation {
  id: string;
  email: string;
  expiresAt: string;
}
interface TeamData {
  id: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  members: TeamMember[];
  invitations: TeamInvitation[];
  seatCount: number;
  seatsTaken: number;
  reservedSeats: number;
  seatsRemaining: number;
  scansPerSeatMonthly: number;
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt: string;
  planExpiresAt: string;
  status: "active" | "canceling" | "expired";
  billingProvider: BillingProvider;
  billingRenewalStatus: string;
  cancelAtPeriodEnd: boolean;
}

function formatDate(value: string | null): string {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleDateString("en-NG", { dateStyle: "medium" });
}

export function TeamManagementCard() {
  const [team, setTeam] = useState<TeamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadTeam = useCallback(async () => {
    try {
      const response = await fetch("/api/team", { cache: "no-store" });
      const payload = (await response.json()) as { team?: TeamData | null; error?: string };
      if (!response.ok) throw new Error(payload.error || "Team details could not be loaded.");
      setTeam(payload.team ?? null);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Team details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadTeam(), 0);
    return () => window.clearTimeout(timer);
  }, [loadTeam]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team?.isOwner || !email.trim() || pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/team/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "Invitation could not be sent.");
      setEmail("");
      setNotice(payload.message || "Invitation sent.");
      await loadTeam();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Invitation could not be sent.");
    } finally {
      setPending(false);
    }
  }

  async function revoke(invitationId: string) {
    if (!team?.isOwner || pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/team/invitations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Invitation could not be revoked.");
      await loadTeam();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Invitation could not be revoked.");
    } finally {
      setPending(false);
    }
  }

  async function removeMember(member: TeamMember) {
    if (!team?.isOwner || member.isOwner || pending) return;
    if (!window.confirm(`Remove ${member.name || member.email || "this member"} from the team?`)) return;
    setPending(true);
    try {
      const response = await fetch("/api/team/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: member.id }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Member could not be removed.");
      await loadTeam();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Member could not be removed.");
    } finally {
      setPending(false);
    }
  }

  if (loading) {
    return <section className="dashboard-card"><div className="loading-inline"><LoaderCircle size={17} className="spin-icon" /> Loading team details…</div></section>;
  }
  if (error && !team) {
    return <section className="dashboard-card"><div className="error-banner" role="alert"><AlertCircle size={15} /> {error}</div><button className="button button-secondary button-small" type="button" onClick={() => void loadTeam()}>Try again</button></section>;
  }
  if (!team) {
    return (
      <section className="dashboard-card team-empty-card">
        <div className="dashboard-card-heading"><h2>Shared team scans</h2><span>Not on a team</span></div>
        <div className="team-empty-copy"><span className="feature-icon"><Users size={19} /></span><p>Team plans pool 50 full-document scans per paid seat each month. Choose a 5-, 10-, or 25-seat team plan from pricing.</p></div>
        <Link className="button button-secondary button-small" href="/#plans">Explore team plans</Link>
        {error ? <p className="team-inline-error" role="alert">{error}</p> : null}
      </section>
    );
  }

  const usagePercent = team.scanQuota > 0 ? Math.min(100, Math.round((team.scansUsed / team.scanQuota) * 100)) : 0;
  return (
    <section className="dashboard-card team-management-card" aria-labelledby="team-card-title">
      <div className="dashboard-card-heading"><h2 id="team-card-title">{team.name}</h2><span>{team.isOwner ? "Owner" : "Member"} · {team.seatCount} seats</span></div>
      <div className="team-quota-row">
        <div><strong>{Math.max(0, team.scanQuota - team.scansUsed)}</strong><span>shared scans remaining</span></div>
        <div><strong>{team.members.length} / {team.seatCount}</strong><span>active seats</span></div>
        <div><strong>{team.reservedSeats}</strong><span>reserved invitations</span></div>
      </div>
      <div className="team-progress" role="progressbar" aria-label="Shared team scans used" aria-valuemin={0} aria-valuemax={team.scanQuota} aria-valuenow={team.scansUsed}>
        <span style={{ width: `${usagePercent}%` }} />
      </div>
      <p className="dashboard-section-help">Used {team.scansUsed} of {team.scanQuota} pooled full scans. Quota resets around {formatDate(team.quotaResetsAt)}. Paid team access through {formatDate(team.planExpiresAt)}.</p>
      <div className="team-section-title"><strong><Users size={14} /> Members</strong><span>{team.seatsRemaining} seat(s) unassigned</span></div>
      <div className="team-member-list">
        {team.members.map((member) => (
          <div className="team-member-row" key={member.id}>
            <span className="team-member-avatar">{(member.name || member.email || "U").slice(0, 1).toUpperCase()}</span>
            <span className="team-member-copy"><strong>{member.name || member.email || "Team member"}</strong><small>{member.email || (member.isOwner ? "Owner" : "Member")}</small></span>
            {member.isOwner ? <span className="team-owner-badge">Owner</span> : team.isOwner ? <button type="button" className="button button-quiet button-small" aria-label={`Remove ${member.name || member.email}`} disabled={pending} onClick={() => void removeMember(member)}><UserMinus size={14} /> Remove</button> : null}
          </div>
        ))}
      </div>

      {team.invitations.length ? (
        <div className="team-invitation-list">
          <div className="team-section-title"><strong><Mail size={14} /> Pending invitations</strong><span>{team.invitations.length}</span></div>
          {team.invitations.map((invitation) => (
            <div className="team-member-row" key={invitation.id}>
              <span className="team-member-copy"><strong>{invitation.email}</strong><small>Expires {formatDate(invitation.expiresAt)}</small></span>
              {team.isOwner ? <button type="button" className="button button-quiet button-small" disabled={pending} onClick={() => void revoke(invitation.id)}>Revoke</button> : null}
            </div>
          ))}
        </div>
      ) : null}

      {team.isOwner ? (
        <form className="team-invite-form" onSubmit={(event) => void invite(event)}>
          <label htmlFor="team-invite-email">Invite an existing or new account by email</label>
          <div><input className="form-control" id="team-invite-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="member@example.com" /><button className="button button-primary button-small" type="submit" disabled={pending || team.seatsRemaining <= 0}>{pending ? "Sending…" : "Send invite"}</button></div>
          <small>The invitation can be accepted only by the matching email address. The invited person must sign in or register before accepting.</small>
        </form>
      ) : null}

      {team.isOwner ? (
        <BillingManagementCard
          scope="team"
          provider={team.billingProvider}
          renewalStatus={team.billingRenewalStatus}
          canCancel={["active", "past_due", "action_required"].includes(team.billingRenewalStatus)}
          periodEnd={team.planExpiresAt}
          onChanged={() => void loadTeam()}
        />
      ) : <div className="billing-status-line"><span><CalendarClock size={14} /> Team renewal</span><strong>{team.cancelAtPeriodEnd ? "Scheduled to stop" : team.billingRenewalStatus}</strong></div>}

      {notice ? <div className="success-banner" role="status">{notice}</div> : null}
      {error ? <div className="error-banner" role="alert"><AlertCircle size={15} /> {error}</div> : null}
      <p className="team-entitlement-note">Team subscriptions provide shared scan capacity and seats. Comparison, grounded Q&amp;A, and Vault still follow each member’s personal plan.</p>
    </section>
  );
}
