import { ArrowRight, CircleDashed, GitBranch, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AtlasLogo } from "@/components/brand/atlas-logo";
import { HeroContour } from "@/components/brand/hero-contour";
import { ThemeToggle } from "@/components/theme";
import { StatusDot } from "@/components/ui/badges";
import { ButtonLink } from "@/components/ui/button";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { LIFECYCLE } from "@/lib/lifecycle";
import { getCurrentUser } from "@/server/auth/current";

const PRINCIPLES = [
  {
    icon: Scale,
    title: "The AI proposes. You approve.",
    text: "Alternatives like ECS Fargate, EKS and EC2 are compared against your priorities, with the trade-offs spelled out. High-impact decisions wait for you.",
  },
  {
    icon: CircleDashed,
    title: "Unknown stays unknown.",
    text: "Every value records where it came from: you, an inference, or nowhere yet. Gaps are never filled with silent defaults.",
  },
  {
    icon: GitBranch,
    title: "One source of truth.",
    text: "A versioned Architecture IR drives the diagram and the validator today, and will drive the Terraform generator (M6), so they can't drift.",
  },
  {
    icon: ShieldCheck,
    title: "Deterministic where it matters.",
    text: "Findings come from versioned rules, never from a model. Planned for M6: Terraform from typed templates, checked with fmt, validate, TFLint and Checkov.",
  },
];

const NOW = [
  "Accounts with email verification and password reset",
  "Personal workspace with role-based access and tenant isolation",
  "Projects with history, archive and restore",
  "Structured requirements you can edit and approve, with an AI analyst for Claude, OpenAI, Gemini or Grok (live provider tests not yet run)",
  "Two to three AWS architecture alternatives, scored by explainable rules against your priorities",
  "Visual designer with versions, compare, restore and draw.io import",
  "30 deterministic security, network and availability rules, with evidence, findings and reasoned overrides",
  "Approval of a finding-free architecture version",
  "Knowledge base of AWS and Terraform documentation plus your private documents, with citations (keyword-based retrieval, not semantic)",
];

/** Built after M6: shown as planned, never as working. */
const LATER = [
  { label: "Terraform generation and review", milestone: 6 },
  { label: "fmt, validate, TFLint and Checkov in an isolated runner", milestone: 6 },
  { label: "Terraform plan with temporary AWS credentials", milestone: 6 },
  { label: "Cost estimates from AWS pricing", milestone: 6 },
  { label: "GitHub pull requests", milestone: 7 },
  { label: "Team workspaces, invitations and billing", milestone: 8 },
  { label: "Production hardening and operations", milestone: 9 },
];

export default async function LandingPage() {
  const user = await getCurrentUser();
  return (
    <div className="min-h-dvh">
      <header className="border-line border-b">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 sm:px-8">
          <Link href="/" aria-label="Atlas home" className="inline-flex">
            <AtlasLogo height={32} />
          </Link>
          <nav className="flex items-center gap-1.5">
            <ThemeToggle />
            {user ? (
              <ButtonLink href="/app" variant="primary">
                Open workspace
              </ButtonLink>
            ) : (
              <>
                <ButtonLink href="/login" variant="ghost">
                  Sign in
                </ButtonLink>
                <ButtonLink href="/register" variant="secondary">
                  Get started
                </ButtonLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        <div className="relative">
          <div className="atlas-dot-grid pointer-events-none absolute inset-0" aria-hidden />
          <section className="relative mx-auto grid max-w-[1200px] items-center gap-10 px-4 pt-20 pb-16 sm:px-8 sm:pt-24 lg:grid-cols-[minmax(0,1fr)_480px]">
            <div>
              <a
                href="#status"
                className="group border-line bg-surface hover:border-line-strong inline-flex h-7 items-stretch overflow-hidden rounded border text-xs transition-colors"
              >
                <span className="bg-elevated text-fg flex items-center px-2.5 font-medium">Early access</span>
                <span className="border-line text-fg-2 flex items-center gap-1.5 border-l px-2.5 font-mono">
                  v0.2 · AWS + Terraform
                  <ArrowRight
                    size={12}
                    className="text-fg-muted group-hover:text-fg transition-colors"
                    aria-hidden
                  />
                </span>
              </a>
              <h1 className="mt-5 max-w-2xl text-4xl leading-[1.08] font-semibold tracking-[-0.03em] sm:text-5xl">
                Design smarter.
                <br />
                <span className="text-fg-2">Build confidently.</span>
              </h1>
              <p className="text-fg-2 mt-5 max-w-xl text-base leading-relaxed">
                Atlas is an AI cloud architecture engineer. Explain what you’re building; Atlas asks the
                questions that matter, proposes AWS architectures with honest trade-offs, and checks the
                design you approve against deterministic rules. Terraform generation is next on the roadmap.
              </p>
              <div className="mt-8 flex flex-wrap gap-2">
                <ButtonLink href={user ? "/app" : "/register"} variant="primary">
                  {user ? "Open workspace" : "Create free account"} <ArrowRight aria-hidden />
                </ButtonLink>
                <ButtonLink href="#status">What works today</ButtonLink>
              </div>
            </div>
            <HeroContour className="hidden w-full lg:block" />
          </section>
        </div>

        <section className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-8" aria-labelledby="lifecycle">
          <h2 id="lifecycle" className="text-fg-muted mb-3 text-xs font-medium">
            The Atlas lifecycle
          </h2>
          <Table>
            <THead>
              <tr>
                <TH className="w-14">#</TH>
                <TH>Stage</TH>
                <TH className="hidden md:table-cell">What happens</TH>
                <TH className="text-right">Status</TH>
              </tr>
            </THead>
            <tbody>
              {LIFECYCLE.map((s, i) => (
                <TR key={s.stage}>
                  <TD className="text-fg-muted font-mono text-xs">{String(i + 1).padStart(2, "0")}</TD>
                  <TD className="font-medium whitespace-nowrap">{s.label}</TD>
                  <TD className="text-fg-2 hidden text-[13px] md:table-cell">{s.description}</TD>
                  <TD className="text-right whitespace-nowrap">
                    <span className="text-fg-muted inline-flex items-center gap-2 font-mono text-xs">
                      <StatusDot status={s.available ? "success" : "idle"} />
                      {s.available ? "available" : `planned · M${s.milestone}`}
                    </span>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        </section>

        <section className="border-line border-y">
          <div className="divide-line mx-auto grid max-w-[1200px] divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {PRINCIPLES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="px-4 py-10 sm:px-8">
                <Icon size={18} strokeWidth={1.5} className="text-fg-2" aria-hidden />
                <h3 className="mt-4 font-medium">{title}</h3>
                <p className="text-fg-2 mt-1.5 text-[13px] leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="status" className="mx-auto max-w-[1200px] scroll-mt-8 px-4 py-20 sm:px-8">
          <h2 className="text-xl font-semibold tracking-[-0.02em]">Built in the open, labeled honestly</h2>
          <p className="text-fg-2 mt-1.5">
            Atlas is under active development. Here’s exactly what this build does.
          </p>
          <div className="mt-8 grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="text-fg-muted text-xs font-medium">Working now</h3>
              <ul className="divide-line border-line mt-3 divide-y border-y">
                {NOW.map((t) => (
                  <li key={t} className="flex min-h-10 items-center gap-3 py-2 text-[13px]">
                    <StatusDot status="success" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-fg-muted text-xs font-medium">Next on the roadmap (not built yet)</h3>
              <ul className="divide-line border-line mt-3 divide-y border-y">
                {LATER.map((s) => (
                  <li key={s.label} className="text-fg-2 flex min-h-10 items-center gap-3 py-2 text-[13px]">
                    <StatusDot status="idle" /> {s.label}
                    <span className="text-fg-muted ml-auto font-mono text-xs">M{s.milestone}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-line border-t">
        <div className="text-fg-muted mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-8">
          <a
            href="https://github.com/Bey0ndStack"
            className="inline-flex items-center gap-3"
            aria-label="A BeyondStack product"
          >
            <span>A product of</span>
            {/* Official BeyondStack corporate logo, unmodified (Bey0ndStack/.github assets/logos). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/beyondstack-logo-primary-dark.svg"
              alt="BeyondStack"
              className="hidden h-5 w-auto dark:block"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/beyondstack-logo-primary-light.svg"
              alt="BeyondStack"
              className="block h-5 w-auto dark:hidden"
            />
          </a>
          <span>AWS and Terraform are trademarks of their respective owners.</span>
        </div>
      </footer>
    </div>
  );
}
