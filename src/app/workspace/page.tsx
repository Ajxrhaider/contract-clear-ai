import { Suspense } from "react";
import { WorkspaceClient } from "@/components/workspace-client";

export const metadata = { title: "Contract review workspace" };

export default function WorkspacePage() {
  return (
    <Suspense fallback={<div className="workspace-page"><div className="container"><div className="loading-card"><span className="spinner" /><strong>Preparing your workspace</strong><p>Your documents are not uploaded until you choose a review action.</p></div></div></div>}>
      <WorkspaceClient />
    </Suspense>
  );
}
