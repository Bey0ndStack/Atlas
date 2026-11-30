# ADR-0017: Official AWS Architecture Icons; Lucide for interface icons

**Status:** Accepted · 2026-11-30 · Extends ADR-0010 (monochrome design system) and ADR-0011 (logo)

## Context

The designer showed AWS resources with generic interface icons, which makes diagrams harder to read and is not
how AWS architects expect to see services. The UI also mixed icon sets.

## Decision

- **AWS services use the official AWS Architecture Icons** (release 2026-01-30, from the `aws-icons` package),
  stored as SVGs in `apps/web/public/icons/aws/` and mapped per catalog kind in `components/designer/icons.tsx`.
  Subnets use the public/private subnet icons; route tables the VPC router icon; security groups the security
  category icon. AWS's usage terms are recorded in `public/icons/NOTICE.md`.
- **Technology logos** (AWS, Terraform, GitHub, Docker, Kubernetes) use the official marks via Simple Icons paths,
  with dark/light variants.
- **Lucide** is the only interface icon set (controls, navigation, status). Tabler was removed.
- Icons never replace text labels, and no emoji or generic symbol stands in for an AWS service.
- The Atlas logo, wordmark, typography and monochrome tokens are unchanged; the AWS icon colors are the only
  colored artwork on the canvas, and cyan remains an occasional accent.

## Consequences

- Canvas colors (edges, grid, minimap, labels) moved to CSS variables so the canvas works in the light theme.
- Adding a catalog kind requires adding its official icon; a missing icon falls back to the category icon.
