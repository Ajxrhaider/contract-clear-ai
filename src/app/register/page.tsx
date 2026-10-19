import { Suspense } from "react";
import { RegisterForm } from "@/components/auth-forms";

export const metadata = { title: "Create an account" };

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="page-shell"><div className="loading-card">Loading account setup…</div></div>}>
      <RegisterForm />
    </Suspense>
  );
}
