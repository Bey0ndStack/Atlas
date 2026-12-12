# ADR-0021: Contour Calm – a quieter palette, shapes instead of dots, a mobile bottom bar

**Status:** Accepted – 2026-12-12 – Supersedes the palette of [ADR-0018](0018-contour-identity.md) (warm graphite +
lime). Keeps ADR-0018's logo geometry and typeface, ADR-0010's restraint (tokens only, one primary action per view)
and [ADR-0017](0017-official-aws-icons-and-lucide.md) (AWS icons for services, Lucide for the interface).

## Context

The owner reviewed the live app on a phone and asked for a calmer, more mature look, no "zero dots", an icon set and
a brand identity, and a mobile layout that works. Findings from that review:

- **Dots everywhere.** Status was a colored dot (Indexed, Ready, Failed all looked alike at a glance and are
  invisible to color-blind users), lists used `list-disc`, timelines used dots, the landing and canvas used dot
  grids, and separators were the middle dot.
- **Lime on warm graphite** is loud for a tool people sit in for hours; saturated lime on long sessions tires the eye.
- **Mobile bug.** On a 390px screen the knowledge page was 765px wide. The cause was an `sr-only` table header
  (`position: absolute`) inside an `overflow-x-auto` wrapper that was not itself positioned, so the header escaped
  the wrapper and widened the document. Text appeared huge and clipped.
- The mobile navigation was a scrolling tab row under the header, which is hard to reach one-handed.

## Decision

1. **Palette "Contour Calm".** Cool slate surfaces (`#14171b` … `#2a3037` dark, `#fafbfc` … `#dfe4ea` light), soft
   off-white text (`#e6e9ed`, never pure white), and **one** calm azure accent (`#8fb4f0` dark, `#2f5fb3` light) for
   the primary action, active navigation, focus and selection. Status colors are muted (`#62c08f`, `#ec7479`,
   `#deaa4d` dark) and always paired with an icon. Tokens stay the single source (`apps/web/src/styles/tokens.css`)
   and every text/background pair is checked against WCAG 2.2 in `tokens.test.ts` (98 assertions).
2. **No dots, ever.** Status uses shapes via `StatusIcon` (success = `CircleCheck`, danger = `OctagonAlert`,
   warning = `TriangleAlert`, idle = `CircleDashed`, in progress = a spinning arc). Severity uses `SeverityIcon`
   (critical `OctagonAlert`, high `TriangleAlert`, medium `CircleAlert`, low `CircleArrowDown`, info `Info`).
   Lists use a short dash (`list-dash`); timelines use a short tick; separators are an en dash " – "; the landing
   hero has no dot grid and the designer canvas uses a line grid (`BackgroundVariant.Lines`). The rule is enforced
   by `no-dots.test.ts`, which fails on `StatusDot`, `atlas-dot`, dot grids, `list-disc`, the middle dot, bullet
   glyphs and tiny round `size-1.5` elements anywhere in `apps/web/src`.
3. **Atlas icon set.** Fifteen custom outline icons for the product's own concepts (contour, requirements,
   alternatives, design, validation, terraform, review, knowledge, rules, cost, region, export, security, analyst,
   spark) in `components/brand/atlas-icons.tsx`, drawn on a 24px grid with 1.75 strokes and round joins so they sit
   next to Lucide. AWS services keep the official icons.
4. **Mobile.** A fixed bottom tab bar (five destinations, safe-area padding, active pill) replaces the top tab row
   below 768px. Tables that scroll sideways get `relative` on their wrapper; `Table` does this by default, and
   `html, body { overflow-x: clip }` is a last-resort net. `tests/e2e/mobile.spec.ts` asserts no horizontal overflow
   at 390px on the main pages.
5. **Brand assets regenerated** from the new tokens with `scripts/brand/render-contour-assets.mjs`; the OG image
   background is a faint line grid, not dots.

## Consequences

- Status reads by shape first and color second, which also fixes color-blind and grayscale reading.
- Any new component must use `StatusIcon`/`SeverityIcon` for state; the dots test will fail the build otherwise.
- ADR-0018's hex values are historical. `docs/DESIGN_SYSTEM.md` and `docs/brand/CONTOUR.md` carry the new ones.
- The accent changed from lime to azure, so screenshots in `docs/screenshots/contour/` predate this ADR.
- Cool slate is a hypothesis about comfort, not a measurement. Revisit after real users have used it for a while.
