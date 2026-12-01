import Link from "next/link";
import { Alert } from "@/components/ui/primitives";
import { AuthCard } from "../auth-card";
import { VerifyEmailForm } from "../auth-forms";

export const metadata = { title: "Verify email" };

/** Verification needs an explicit click (POST), so link scanners that prefetch URLs cannot consume tokens. */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthCard title="Verify your email" subtitle="Confirm this address belongs to you.">
      {token ? (
        <VerifyEmailForm token={token} />
      ) : (
        <Alert tone="danger" title="Missing verification token">
          Open the link from your email. You can resend it from your{" "}
          <Link href="/app" className="text-fg underline underline-offset-2">
            workspace
          </Link>
          .
        </Alert>
      )}
    </AuthCard>
  );
}
