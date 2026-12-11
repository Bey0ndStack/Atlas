"use client";

import { Download, FileCode2, LoaderCircle, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badges";
import { Alert, EmptyState, Mono } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { ApiError, architectureApi, type ArchitectureOverview } from "./api";
import { terraformApi, type TerraformBundle, type TerraformRefusal } from "./terraform-api";
import { blockerLines, blockerTitle } from "./terraform-blockers";

/** Shown whenever files are listed. Generation never runs the Terraform CLI in this slice. */
const NOT_VALIDATED = "Not validated by terraform validate yet";

type Loaded = { version: number; bundle: TerraformBundle | null; refusal: TerraformRefusal | null };

export function TerraformPanel({
  org,
  project,
  canGenerate,
}: {
  org: string;
  project: string;
  canGenerate: boolean;
}) {
  const arch = useRef(architectureApi(org, project)).current;
  const tf = useRef(terraformApi(org, project)).current;
  const [overview, setOverview] = useState<ArchitectureOverview | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const o = await arch.overview();
      setOverview(o);
      // The approved version is the one Terraform is generated from; otherwise ask about the working version so the
      // refusal explains what is missing.
      const version = o.approval?.version ?? o.working?.version ?? null;
      if (version === null) return setLoaded(null);
      const r = await tf.files(version);
      setLoaded({ version, bundle: r.ok ? r.bundle : null, refusal: r.ok ? null : r.refusal });
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load Terraform.");
    }
  }, [arch, tf]);

  useEffect(() => {
    void load();
  }, [load]);

  async function generate(version: number) {
    setBusy(true);
    setError(null);
    try {
      const r = await tf.generate(version);
      setLoaded({ version, bundle: r.ok ? r.bundle : null, refusal: r.ok ? null : r.refusal });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not generate Terraform.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !overview)
    return (
      <Alert
        tone="danger"
        title="Terraform is unavailable"
        action={
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    );
  if (!overview)
    return (
      <div
        className="border-line text-fg-muted flex h-40 items-center justify-center gap-2 rounded-lg border text-[13px]"
        aria-busy="true"
      >
        <LoaderCircle size={16} className="animate-spin" aria-hidden /> Loading Terraform…
      </div>
    );

  const architectureHref = `/w/${org}/projects/${project}/architecture`;
  if (!loaded)
    return (
      <EmptyState
        icon={<FileCode2 />}
        title="No architecture to generate from"
        description="Terraform is generated only from an approved architecture version."
        action={
          <Link className="text-fg underline underline-offset-4" href={architectureHref}>
            Go to Architecture
          </Link>
        }
      />
    );

  const { version, bundle, refusal } = loaded;
  const editable = canGenerate && !overview.project.archived;
  return (
    <div className="space-y-6">
      {error ? (
        <Alert tone="danger" title="That didn’t work">
          {error}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            Terraform <Mono>v{version}</Mono>
            {bundle ? (
              <StatusBadge status="success">generated</StatusBadge>
            ) : (
              <StatusBadge status="danger">refused</StatusBadge>
            )}
          </h2>
          <p className="text-fg-2 mt-0.5">
            {bundle
              ? `Generated from approved architecture v${version} by template generator ${bundle.generatorVersion}. The same architecture always produces the same files.`
              : `Atlas will not generate Terraform for v${version} until the items below are resolved.`}
          </p>
        </div>
        <div className="flex gap-2">
          {editable && refusal && !bundle ? (
            // Generation would refuse for the same reasons (the GET above is deterministic): offer a re-check
            // after the blockers are fixed instead of a button that is guaranteed to fail.
            <Button
              disabled={busy}
              onClick={() => void load()}
              title="Resolve the items below, then check again"
            >
              Check again
            </Button>
          ) : editable ? (
            <Button disabled={busy} onClick={() => void generate(version)}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
              {bundle ? "Generate again" : "Generate Terraform"}
            </Button>
          ) : null}
          {bundle ? (
            <a className={buttonVariants({ variant: "primary" })} href={tf.archiveUrl(version)} download>
              <Download aria-hidden /> Download ZIP
            </a>
          ) : null}
        </div>
      </div>

      <Alert tone="neutral" title={NOT_VALIDATED}>
        Files are produced from templates and have not been through terraform fmt, init, validate, TFLint or
        Checkov. Review them before use. Atlas never runs terraform apply.
      </Alert>

      {refusal ? <Refusal refusal={refusal} architectureHref={architectureHref} /> : null}
      {bundle ? <Viewer bundle={bundle} /> : null}
    </div>
  );
}

function Refusal({ refusal, architectureHref }: { refusal: TerraformRefusal; architectureHref: string }) {
  return (
    <section aria-labelledby="tf-refusal" className="border-line space-y-4 rounded-lg border p-4">
      <div>
        <h3 id="tf-refusal" className="text-[15px] font-semibold">
          Terraform was not generated
        </h3>
        <p className="text-fg-2 mt-0.5">
          {refusal.message}{" "}
          <Link className="text-fg underline underline-offset-4" href={architectureHref}>
            Open the architecture
          </Link>
        </p>
      </div>
      <ul className="space-y-4">
        {refusal.blockers.map((b, i) => {
          const lines = blockerLines(b);
          return (
            <li key={`${b.code}-${i}`} className="border-line border-l-2 pl-3">
              <p className="text-fg font-medium">
                {blockerTitle(b.code)} <Mono>{b.code}</Mono>
              </p>
              <p className="text-fg-2">{b.message}</p>
              {lines.length ? (
                <ul className="text-fg-2 mt-1.5 space-y-0.5 font-mono text-xs">
                  {lines.map((l, j) => (
                    <li key={j}>{l}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Viewer({ bundle }: { bundle: TerraformBundle }) {
  const [selected, setSelected] = useState(
    bundle.files.find((f) => f.path === "README.md")?.path ?? bundle.files[0]?.path,
  );
  const file = useMemo(
    () => bundle.files.find((f) => f.path === selected) ?? bundle.files[0],
    [bundle, selected],
  );
  if (!file)
    return (
      <EmptyState icon={<FileCode2 />} title="No files" description="The generator returned an empty tree." />
    );
  return (
    <div className="border-line grid overflow-hidden rounded-lg border md:grid-cols-[260px_1fr]">
      <nav
        aria-label="Generated files"
        className="border-line max-h-[560px] overflow-auto border-b p-1.5 md:border-r md:border-b-0"
      >
        <p className="text-fg-muted px-2 py-1.5 text-xs">{bundle.files.length} files</p>
        <ul>
          {bundle.files.map((f) => (
            <li key={f.path}>
              <button
                type="button"
                aria-current={f.path === file.path ? "true" : undefined}
                onClick={() => setSelected(f.path)}
                className={cn(
                  "hover:bg-elevated flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left font-mono text-xs",
                  f.path === file.path ? "bg-elevated text-fg" : "text-fg-2",
                )}
              >
                <span className="truncate">{f.path}</span>
                <span className="text-fg-muted tabular-nums">{f.bytes} B</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">
        <div className="border-line flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
          <Mono className="text-fg">{file.path}</Mono>
          <Mono title={file.sha256}>sha256 {file.sha256.slice(0, 12)}</Mono>
        </div>
        <pre
          tabIndex={0}
          aria-label={`Contents of ${file.path}`}
          className="text-fg max-h-[520px] overflow-auto p-3 font-mono text-xs leading-relaxed"
        >
          {file.content || "(empty file)"}
        </pre>
      </div>
    </div>
  );
}
