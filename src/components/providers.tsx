"use client";

import type { ReactNode } from "react";
import { SessionProvider } from "next-auth/react";
import { BillingProviderState } from "@/components/billing-provider-state";

export function AppProviders({ children }: { children: ReactNode }) {
  return <SessionProvider><BillingProviderState>{children}</BillingProviderState></SessionProvider>;
}
