import Link from "next/link";
import { AuthCard } from "../auth-card";
import { ForgotPasswordForm } from "../auth-forms";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your account email and we'll send a single-use reset link."
      footer={
        <Link href="/login" className="text-accent font-semibold hover:underline">
          Back to sign in
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
