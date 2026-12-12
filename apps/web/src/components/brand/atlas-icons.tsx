import type { ReactNode, SVGProps } from "react";
import { cn } from "@/lib/cn";

/**
 * Atlas icon set (ADR-0021). Product concepts that Lucide does not cover, drawn to the same rules so they sit
 * beside Lucide icons without a seam: 24px grid, 1.75px round-cap strokes, `currentColor`, outline only.
 * House rules: no filled shapes, no dots (a point is never drawn as a circle), angled strokes echo the Contour
 * mark. Icons are decorative (`aria-hidden`); put the meaning in a visible label or `aria-label` on the parent.
 */
export type AtlasIconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

function icon(name: string, paths: ReactNode) {
  function AtlasIcon({ size = 20, strokeWidth = 1.75, className, ...rest }: AtlasIconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        focusable="false"
        data-atlas-icon={name}
        className={cn("shrink-0", className)}
        {...rest}
      >
        {paths}
      </svg>
    );
  }
  AtlasIcon.displayName = `AtlasIcon(${name})`;
  return AtlasIcon;
}

/** The Contour mark as a single-color glyph: three lines rising to a summit. */
export const ContourIcon = icon(
  "contour",
  <>
    <path d="M3 19 12 4l9 15" />
    <path d="M7 19l5-8.5L17 19" />
    <path d="M10.5 19 12 16.5l1.5 2.5" />
  </>,
);

/** Stage 1: what the user wants to build. */
export const RequirementsIcon = icon(
  "requirements",
  <>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <path d="M9 8h6M9 12h6M9 16h3" />
  </>,
);

/** Stage 2: several architectures to compare. */
export const AlternativesIcon = icon(
  "alternatives",
  <>
    <path d="M4 12h5.5" />
    <path d="M9.5 12 17 6.5M9.5 12l7.5 5.5" />
    <path d="M14 6h3.5v3.5M14 18h3.5v-3.5" />
  </>,
);

/** Stage 3: the visual architecture. */
export const DesignIcon = icon(
  "design",
  <>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="8.5" y="14" width="7" height="7" rx="1.5" />
    <path d="M6.5 10v2.2h11V10M12 12.2V14" />
  </>,
);

/** Stage 4: deterministic validation against the rules. */
export const ValidationIcon = icon(
  "validation",
  <>
    <path d="M12 3 19 6v5.2c0 4.4-2.9 8.2-7 9.8-4.1-1.6-7-5.4-7-9.8V6z" />
    <path d="m9 12 2.1 2.1L15.2 10" />
  </>,
);

/** Stage 5: generated infrastructure code. */
export const TerraformIcon = icon(
  "terraform",
  <>
    <path d="m12 3 9 4.5-9 4.5-9-4.5z" />
    <path d="m3 12 9 4.5 9-4.5" />
    <path d="m3 16.5 9 4.5 9-4.5" />
  </>,
);

/** Stage 6: human review and export. */
export const ReviewIcon = icon(
  "review",
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 4.5 4.5" />
    <path d="m8 10.5 1.8 1.8L13 9" />
  </>,
);

export const KnowledgeIcon = icon(
  "knowledge",
  <>
    <path d="M3 5.5c3-1 6-1 9 1v13c-3-2-6-2-9-1z" />
    <path d="M21 5.5c-3-1-6-1-9 1v13c3-2 6-2 9-1z" />
  </>,
);

export const RulesIcon = icon(
  "rules",
  <>
    <path d="m4 6.5 1.5 1.5L8 5.5M4 12.5 5.5 14 8 11.5M4 18.5 5.5 20 8 17.5" />
    <path d="M11.5 7H20M11.5 13H20M11.5 19H20" />
  </>,
);

export const CostIcon = icon(
  "cost",
  <>
    <path d="M3 20h18" />
    <path d="M6 20v-6M12 20V5M18 20v-9" />
  </>,
);

export const RegionIcon = icon(
  "region",
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3c3.2 3.1 3.2 14.9 0 18-3.2-3.1-3.2-14.9 0-18z" />
  </>,
);

export const ExportIcon = icon(
  "export",
  <>
    <path d="M12 3v12" />
    <path d="m7 10.5 5 4.5 5-4.5" />
    <path d="M4 20h16" />
  </>,
);

export const SecurityIcon = icon(
  "security",
  <>
    <rect x="5" y="11" width="14" height="10" rx="2.5" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
);

/** The requirements analyst conversation. */
export const AnalystIcon = icon(
  "analyst",
  <>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V15a1.5 1.5 0 0 1-1.5 1.5H10L5 20.5v-4H5.5A1.5 1.5 0 0 1 4 15z" />
    <path d="M8.5 9h7M8.5 12h4" />
  </>,
);

/** AI assistance. A four-point spark, never a face or a robot. */
export const SparkIcon = icon(
  "spark",
  <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />,
);

export const ATLAS_ICONS = {
  contour: ContourIcon,
  requirements: RequirementsIcon,
  alternatives: AlternativesIcon,
  design: DesignIcon,
  validation: ValidationIcon,
  terraform: TerraformIcon,
  review: ReviewIcon,
  knowledge: KnowledgeIcon,
  rules: RulesIcon,
  cost: CostIcon,
  region: RegionIcon,
  export: ExportIcon,
  security: SecurityIcon,
  analyst: AnalystIcon,
  spark: SparkIcon,
} as const;
export type AtlasIconName = keyof typeof ATLAS_ICONS;

/** Lifecycle stage → icon, in product order (Requirements → Review & export). */
export const STAGE_ICONS = [
  RequirementsIcon,
  AlternativesIcon,
  DesignIcon,
  ValidationIcon,
  TerraformIcon,
  ReviewIcon,
] as const;
