import type { ProjectStageValue } from "@/server/db/schema";

/**
 * The Atlas engineering lifecycle (docs/PRD.md §4). `available` reflects what is actually
 * implemented in this build, so the UI never presents a planned stage as working.
 */
export type LifecycleStage = {
  stage: ProjectStageValue;
  label: string;
  description: string;
  milestone: number;
  available: boolean;
  /** Status text of a stage that is not complete in this build (default "not available"). */
  unavailableStatus?: string;
};

export const LIFECYCLE: LifecycleStage[] = [
  {
    stage: "REQUIREMENTS",
    label: "Requirements",
    description:
      "Describe what you are building; Atlas extracts structured requirements and asks what is missing.",
    milestone: 2,
    available: true,
  },
  {
    stage: "ARCHITECTURE",
    label: "Alternatives",
    description: "Compare explainable AWS architecture alternatives against your priorities.",
    milestone: 3,
    available: true,
  },
  {
    stage: "DESIGN",
    label: "Visual design",
    description: "Edit the selected architecture on a canvas synchronized with the Architecture IR.",
    milestone: 4,
    available: true,
  },
  {
    stage: "VALIDATION",
    label: "Architecture validation",
    description:
      "Deterministic security, network, availability and dependency rules check the architecture model; a version with no blocking findings can be approved. This checks the architecture, not Terraform.",
    milestone: 5,
    available: true,
  },
  {
    stage: "GENERATION",
    label: "Terraform",
    description:
      "Terraform for the supported AWS resource kinds can be generated from an approved architecture in the Terraform tab. The code is not validated or planned yet.",
    milestone: 6,
    available: false,
    unavailableStatus: "generator only",
  },
  {
    stage: "REVIEW",
    label: "Review & export",
    description: "Planned for M6: reviewing generated code after validation. Not available yet.",
    milestone: 6,
    available: false,
  },
];

const indexOf = (stage: ProjectStageValue) => LIFECYCLE.findIndex((s) => s.stage === stage);
const VALIDATION_INDEX = indexOf("VALIDATION");

/**
 * The stage the project has really reached: the stored stage, or the last available stage before it when the
 * stored stage is not built. Projects approved before M5.1 were stored as GENERATION although no generator
 * exists; they read as approved architectures, never as Terraform in progress.
 */
export function effectiveStage(stage: ProjectStageValue): ProjectStageValue {
  let i = indexOf(stage);
  if (i < 0) return "REQUIREMENTS";
  while (i > 0 && !LIFECYCLE[i]!.available) i--;
  return LIFECYCLE[i]!.stage;
}

/** The stage name shown in project lists. Only approval moves a project to architecture validation. */
export function stageLabel(stage: ProjectStageValue) {
  const s = effectiveStage(stage);
  return s === "VALIDATION" ? "Architecture approved" : LIFECYCLE[indexOf(s)]!.label;
}

export type SegmentState = "done" | "active" | "planned" | "unavailable";

/** What the architecture API reports about the approved version (null: none approved; undefined: not known). */
export type ApprovalInfo = { version: number; stale: boolean; reasons: string[] } | null | undefined;

export type LifecycleView = {
  segments: {
    stage: ProjectStageValue;
    label: string;
    milestone: number;
    state: SegmentState;
    status: string;
    /** 0–100, drawn as the segment's bottom line. */
    progress: number;
  }[];
  title: string;
  description: string;
  approved: boolean;
};

const NO_TERRAFORM =
  "You can generate Terraform for the supported resource kinds in the Terraform tab; generated code has not been validated or planned yet.";

/**
 * Lifecycle display derived from the stored project stage and, when known, the approval state. Unavailable
 * stages are never done or current; architecture approval is a terminal state until M6 exists.
 */
export function lifecycleView(
  stage: ProjectStageValue,
  opts: { progress?: number; approval?: ApprovalInfo } = {},
): LifecycleView {
  const current = indexOf(effectiveStage(stage));
  const approved = current >= VALIDATION_INDEX && opts.approval !== null;
  const stale = Boolean(opts.approval?.stale);

  const segments = LIFECYCLE.map((s, i) => {
    const base = { stage: s.stage, label: s.label, milestone: s.milestone };
    if (!s.available)
      return {
        ...base,
        state: "unavailable" as const,
        status: s.unavailableStatus ?? "not available",
        progress: 0,
      };
    if (i < current) return { ...base, state: "done" as const, status: "done", progress: 100 };
    if (i === current && approved)
      return stale
        ? { ...base, state: "active" as const, status: "approved – review needed", progress: 100 }
        : { ...base, state: "done" as const, status: "approved", progress: 100 };
    if (i === current) {
      const pct = Math.max(0, Math.min(100, Math.round(opts.progress ?? 0)));
      return {
        ...base,
        state: "active" as const,
        status: pct > 0 ? `current – ${pct}%` : "current",
        progress: pct,
      };
    }
    return { ...base, state: "planned" as const, status: "planned", progress: 0 };
  });

  if (approved) {
    const which = opts.approval ? `Version v${opts.approval.version}` : "The approved version";
    if (stale)
      return {
        segments,
        approved,
        title: "Architecture approved – review needed",
        description: `${which} is approved, but it may no longer match the project: ${opts.approval!.reasons.join(" ")} Review it in the Architecture tab. ${NO_TERRAFORM}`,
      };
    return {
      segments,
      approved,
      title: "Architecture approved",
      description: `${which} passed Atlas's deterministic architecture rules with no blocking findings and was approved. ${NO_TERRAFORM}`,
    };
  }
  const s = LIFECYCLE[current]!;
  return { segments, approved, title: `Current stage – ${s.label}`, description: s.description };
}
