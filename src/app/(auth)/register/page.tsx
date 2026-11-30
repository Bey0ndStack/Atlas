import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current";
import { AuthCard } from "../auth-card";
import { RegisterForm } from "../auth-forms";

export const metadata = { title: "Create account" };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/app");
  return (
    <AuthCard
      title="Create your Atlas account"
      subtitle="You get a personal workspace on the Community plan. No card required."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="text-accent font-semibold hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthCard>
  );
}
