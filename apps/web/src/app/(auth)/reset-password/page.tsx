import Link from "next/link";
import { Alert } from "@/components/ui/primitives";
import { AuthCard } from "../auth-card";
import { ResetPasswordForm } from "../auth-forms";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthCard
      title="Choose a new password"
      subtitle="Setting a new password signs out all existing sessions."
    >
      {token ? (
        <ResetPasswordForm token={token} />
      ) : (
        <Alert tone="danger" title="Missing reset token">
          Open the link from your email, or{" "}
          <Link href="/forgot-password" className="text-fg underline underline-offset-2">
            request a new one
          </Link>
          .
        </Alert>
      )}
    </AuthCard>
  );
}
