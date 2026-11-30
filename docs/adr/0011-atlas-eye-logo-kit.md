# ADR-0011: Official Atlas logo — the "Atlas Pipeline" eye logo kit

**Status:** Accepted · 2026-11-30 · Supersedes the logo part of ADR-0010 (holographic Kalam "A")

## Context

BeyondStack supplied an official logo kit for Atlas: a gold eye with teal pipeline traces and an
"ATLAS / BY BEYONDSTACK" serif wordmark, in color (dark/light backgrounds), one-color white/black, stacked
and mark-only variants, plus favicons, an app icon and an OG image.

## Decision

- Ship the kit unmodified in `public/brand/kit/`; favicon, apple-touch icon and OG image follow its usage notes.
- UI uses "-tight" copies whose only change is a viewBox fitted to the artwork, for exact sizing.
- Retire the holographic Kalam "A" logo, its generator script, the Kalam font and the shimmer animation.
- The monochrome UI rules of ADR-0010 are unchanged: the logo is the single exception where gold, teal and
  gradients appear.

## Consequences

- One official, designer-made identity across app, favicon and social previews.
  − The gold palette lives only in the logo files; it must not leak into UI tokens.
  − Logo updates mean replacing kit files and re-running `scripts/brand/tighten_logo_kit.mjs`.
