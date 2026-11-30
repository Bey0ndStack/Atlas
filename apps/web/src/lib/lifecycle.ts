import type { ProjectStageValue } from "@/server/db/schema";

/**
 * The Atlas engineering lifecycle (docs/PRD.md §4). `available` reflects what is actually
 * implemented in this build, so the UI never presents a planned stage as working.
 */
export const LIFECYCLE: {
  stage: ProjectStageValue;
  label: string;
  description: string;
  milestone: number;
  available: boolean;
}[] = [
  {
    stage: "REQUIREMENTS",
    label: "Requirements",
    description:
      "Describe what you are building; Atlas extracts structured requirements and asks what is missing.",
    milestone: 2,
    available: false,
  },
  {
    stage: "ARCHITECTURE",
    label: "Alternatives",
    description: "Compare explainable AWS architecture alternatives against your priorities.",
    milestone: 3,
    available: false,
  },
  {
    stage: "DESIGN",
    label: "Visual design",
    description: "Edit the selected architecture on a canvas synchronized with the Architecture IR.",
    milestone: 4,
    available: false,
  },
  {
    stage: "VALIDATION",
    label: "Validation",
    description: "Deterministic security, network and availability rules with evidence.",
    milestone: 5,
    available: false,
  },
  {
    stage: "GENERATION",
    label: "Terraform",
    description:
      "Deterministic Terraform from the approved architecture, validated with fmt, validate, TFLint and Checkov.",
    milestone: 6,
    available: false,
  },
  {
    stage: "REVIEW",
    label: "Review & export",
    description: "Review generated code and download the project.",
    milestone: 6,
    available: false,
  },
];

export function stageLabel(stage: ProjectStageValue) {
  return LIFECYCLE.find((s) => s.stage === stage)?.label ?? stage;
}
