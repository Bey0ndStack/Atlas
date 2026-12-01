# ADR-0010: Monochrome design system and Atlas product identity

**Status:** Accepted · 2026-11-30 · Supersedes the cyan-led styling of the v0.1 foundation · Logo decision superseded by [ADR-0011](0011-atlas-eye-logo-kit.md) · Palette and typeface superseded by [ADR-0018](0018-contour-identity.md)

## Context

The first UI applied the BeyondStack corporate palette (navy + Electric Teal) directly. Product direction:
Atlas is a separate SaaS product and should feel like a premium engineering console (black, white, gray),
with BeyondStack identity preserved but not dominant.

## Decision

- Monochrome `--atlas-*` tokens as the only color source; Tailwind's default palette is disabled.
- Semantic green/red/amber only for real status; corporate teal (`#33D6C5`, from the official logo) only as a
  tiny accent (active nav bar, caret/selection, one detail per screen).
- A distinct Atlas logo (holographic Kalam "A" mark + Kalam wordmark) shipped as outlined SVG; the official
  BeyondStack logo is kept unmodified as a product credit.
- Tabler outline icons replace Lucide; Instrument Sans 400/500/600 + JetBrains Mono 400/500 as woff2.
- Tables and dividers over card grids; a segmented stage stepper.

## Consequences

- Calm, professional, brand-consistent UI where color always means something.
- Token-only theming makes light mode and future white-labeling cheap.
  − Kalam glyphs are vendored (OFL) for the logo generator; logo changes require re-running the script.
