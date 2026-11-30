import {
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  GitBranch,
  Scale,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { AtlasLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { LIFECYCLE } from "@/lib/lifecycle";
import { getCurrentUser } from "@/server/auth/current";

const PRINCIPLES = [
  {
    icon: Scale,
    title: "The AI proposes. You approve.",
    text: "Atlas compares alternatives such as ECS Fargate, EKS and EC2 against your priorities and explains the trade-offs. High-impact decisions always wait for you.",
  },
  {
    icon: CircleDashed,
    title: "Unknown stays unknown.",
    text: "Every value carries provenance: specified by you, inferred, or still unknown. Atlas never fills a gap with a silent default.",
  },
  {
    icon: Workflow,
    title: "One source of truth.",
    text: "A versioned Architecture IR drives the diagram, the validator and the Terraform generator, so they can't drift apart.",
  },
  {
    icon: ShieldCheck,
    title: "Deterministic where it matters.",
    text: "Terraform comes from typed templates, not free-form model output, and is checked with fmt, validate, TFLint and Checkov.",
  },
];

const NOW = [
  "Accounts with email verification and password reset",
  "Personal workspace with role-based access",
  "Projects with history, archive and restore",
  "Architecture & Requirements IR v0 schemas and structural validator",
];

export default async function LandingPage() {
  const user = await getCurrentUser();
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <AtlasLogo />
        <nav className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <ButtonLink href="/app" size="sm">
              Open workspace
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm">
                Sign in
              </ButtonLink>
              <ButtonLink href="/register" size="sm">
                Get started
              </ButtonLink>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 sm:pt-24">
          <Badge tone="signal">Early access · v0.1</Badge>
          <h1 className="mt-5 max-w-3xl text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
            Design smarter.
            <br />
            <span className="text-signal">Build confidently.</span>
          </h1>
          <p className="text-muted-foreground mt-6 max-w-2xl text-lg leading-relaxed">
            Atlas is an AI cloud architecture engineer. Explain what you’re building; Atlas asks the questions
            that matter, proposes AWS architectures with honest trade-offs, and turns the design you approve
            into validated Terraform.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={user ? "/app" : "/register"} size="lg">
              {user ? "Open workspace" : "Create free account"} <ArrowRight aria-hidden />
            </ButtonLink>
            <ButtonLink href="#status" variant="secondary" size="lg">
              What works today
            </ButtonLink>
          </div>

          <ol className="mt-16 grid gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="The Atlas lifecycle">
            {LIFECYCLE.map((s, i) => (
              <li key={s.stage} className="border-border bg-surface relative rounded-lg border p-4">
                <span className="text-signal font-mono text-xs">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-2 font-bold">{s.label}</p>
                <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{s.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-border bg-surface border-y">
          <div className="mx-auto grid max-w-6xl gap-8 px-6 py-16 sm:grid-cols-2">
            {PRINCIPLES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <Icon className="text-signal mt-1 size-5 shrink-0" aria-hidden />
                <div>
                  <h2 className="font-bold">{title}</h2>
                  <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="status" className="mx-auto max-w-6xl scroll-mt-8 px-6 py-16">
          <h2 className="text-2xl font-bold tracking-tight">Built in the open, labeled honestly</h2>
          <p className="text-muted-foreground mt-2 max-w-2xl">
            Atlas is under active development. Here’s exactly what this build does.
          </p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="border-border rounded-lg border p-5">
              <p className="font-bold">Working now</p>
              <ul className="mt-3 space-y-2 text-sm">
                {NOW.map((t) => (
                  <li key={t} className="flex gap-2">
                    <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-border rounded-lg border p-5">
              <p className="font-bold">Next on the roadmap</p>
              <ul className="text-muted-foreground mt-3 space-y-2 text-sm">
                {LIFECYCLE.map((s) => (
                  <li key={s.stage} className="flex gap-2">
                    <GitBranch className="mt-0.5 size-4 shrink-0" aria-hidden /> {s.label}{" "}
                    <span className="ml-auto font-mono text-xs">M{s.milestone}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-border border-t">
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm">
          <span>
            Atlas by Beyond<span className="font-bold">Stack</span>
          </span>
          <span>AWS and Terraform are trademarks of their respective owners.</span>
          {!user ? (
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
