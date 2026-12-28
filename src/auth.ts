import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectToDatabase } from "@/lib/mongodb";
import { checkRateLimit, getClientAddress } from "@/lib/rate-limit";
import User, { USER_PLAN_LIMITS, type UserPlan } from "@/models/User";
import { getAuthSecret } from "@/lib/auth-secret";
import { resolveVerifiedGoogleIdentity } from "@/lib/google-identity";

const CredentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});

const providers: Provider[] = [
  Credentials({
    name: "Email and password",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(rawCredentials, request) {
      const parsed = CredentialsSchema.safeParse(rawCredentials);
      if (!parsed.success) return null;

      const ip = getClientAddress(request.headers);
      if (!checkRateLimit(`credentials:${ip}`, 12, 15 * 60 * 1000).allowed) return null;

      await connectToDatabase();
      const user = await User.findOne({ email: parsed.data.email.toLowerCase() })
        .select("+passwordHash")
        .exec();
      if (!user?.passwordHash || !user.emailVerified) return null;

      const passwordMatches = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!passwordMatches) return null;

      return {
        id: String(user._id),
        name: user.name ?? null,
        email: user.email ?? null,
        image: user.image ?? null,
      };
    },
  }),
];

// Google OAuth is enabled whenever its server-side credentials are configured.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.unshift(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  );
}

function copyUserState(
  token: Record<string, unknown>,
  user: {
    _id: unknown;
    plan: UserPlan;
    scanQuota: number;
    scansUsed: number;
    contractVaultEnabled: boolean;
  },
): void {
  token.sub = String(user._id);
  token.plan = user.plan;
  token.scanQuota = user.scanQuota;
  token.scansUsed = user.scansUsed;
  token.contractVaultEnabled = user.contractVaultEnabled;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: getAuthSecret(),
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  providers,
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const googleProfile = profile && typeof profile === "object"
        ? profile as Record<string, unknown>
        : null;
      const identity = resolveVerifiedGoogleIdentity({
        userEmail: user.email,
        userEmailVerified: user.emailVerified,
        profile: googleProfile,
      });
      if (!identity) return false;

      await connectToDatabase();
      const { email, emailVerified } = identity;
      await User.findOneAndUpdate(
        { email },
        {
          $set: {
            email,
            name: user.name ?? null,
            image: user.image ?? null,
            emailVerified,
          },
          $setOnInsert: {
            plan: "free",
            scanQuota: USER_PLAN_LIMITS.free,
            scansUsed: 0,
            contractVaultEnabled: false,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
      ).exec();
      return true;
    },
    async jwt({ token, user }) {
      await connectToDatabase();
      let databaseUser = null;

      if (user?.email) {
        databaseUser = await User.findOne({ email: user.email.toLowerCase() }).exec();
      }
      if (!databaseUser && token.sub && /^[a-f\d]{24}$/i.test(token.sub)) {
        databaseUser = await User.findById(token.sub).exec();
      }

      if (databaseUser) copyUserState(token, databaseUser);
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.plan = (token.plan as UserPlan | undefined) ?? "free";
        session.user.scanQuota = typeof token.scanQuota === "number" ? token.scanQuota : -1;
        session.user.scansUsed = typeof token.scansUsed === "number" ? token.scansUsed : 0;
        session.user.contractVaultEnabled = token.contractVaultEnabled === true;
      }
      return session;
    },
  },
});
