import type { DefaultSession } from "next-auth";
import type { UserPlan } from "@/models/User";

declare module "next-auth" {
  interface User {
    emailVerified?: Date | null;
  }

  interface Session {
    user: {
      id: string;
      plan: UserPlan;
      scanQuota: number;
      scansUsed: number;
      contractVaultEnabled: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    plan?: UserPlan;
    scanQuota?: number;
    scansUsed?: number;
    contractVaultEnabled?: boolean;
  }
}
