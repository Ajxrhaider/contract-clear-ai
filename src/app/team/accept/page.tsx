import { Suspense } from "react";
import { TeamInvitationAcceptClient } from "@/components/team-invitation-accept";

export const dynamic = "force-dynamic";

export default function AcceptTeamInvitationPage() {
  return (
    <Suspense fallback={<div className="payment-page"><div className="payment-card">Loading team invitation…</div></div>}>
      <TeamInvitationAcceptClient />
    </Suspense>
  );
}
