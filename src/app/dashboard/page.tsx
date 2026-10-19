import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { DashboardClient } from "@/components/dashboard-client";

export const metadata = { title: "Your dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect(`/sign-in?callbackUrl=${encodeURIComponent("/dashboard")}`);

  return (
    <Suspense fallback={<div className="dashboard-page"><div className="container"><div className="loading-card"><span className="spinner" /><strong>Loading your dashboard</strong><p>Your plan and recent report history are being prepared.</p></div></div></div>}>
      <DashboardClient />
    </Suspense>
  );
}
