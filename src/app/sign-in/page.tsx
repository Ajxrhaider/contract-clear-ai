import { Suspense } from "react";
import { SignInForm } from "@/components/auth-forms";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="page-shell"><div className="loading-card">Loading secure sign-in…</div></div>}>
      <SignInForm />
    </Suspense>
  );
}
