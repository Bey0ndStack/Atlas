import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/primitives";
import { getCurrentUser } from "@/server/auth/current";
import { AuthCard } from "../auth-card";
import { LoginForm } from "../auth-forms";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  if (await getCurrentUser()) redirect("/app");
  const { next, reset } = await searchParams;
  return (
    <AuthCard
      title="Sign in to Atlas"
      subtitle="Design smarter. Build confidently."
      footer={
        <>
          New to Atlas?{" "}
          <Link href="/register" className="text-accent font-semibold hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      {reset ? (
        <div className="mb-4">
          <Alert tone="success">
            Password updated. All other sessions were signed out. Sign in with your new password.
          </Alert>
        </div>
      ) : null}
      <LoginForm next={next} />
    </AuthCard>
  );
}
