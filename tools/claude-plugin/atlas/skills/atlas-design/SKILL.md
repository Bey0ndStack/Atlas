---
name: atlas-design
description: This skill should be used when working on how Atlas by BeyondStack looks and feels — "Atlas design system", "colors", "palette", "icons", "logo", "brand", "remove the dots", "status indicator", "mobile layout", "bottom nav", "table overflows on phone", "chat reply animation / streaming UI", "is this component on-brand", or before adding or restyling any Atlas UI.
---

# Atlas design rules (Contour Calm)

Decisions: ADR-0021 (palette, no dots, mobile) and ADR-0022 (streaming chat). Full tokens and component list:
`docs/DESIGN_SYSTEM.md`; brand: `docs/brand/CONTOUR.md`, `docs/brand/ICONS.md`. Reply to the owner in Egyptian Arabic.

## The rules (each one is enforced by a test, so a violation fails CI)

1. **Tokens only.** Colors come from `apps/web/src/styles/tokens.css` (`--atlas-*`) through Tailwind utilities
   (`bg-surface`, `text-fg-2`, `border-line`, `bg-brand`). No hex in components. `tokens.test.ts` checks 98 WCAG pairs.
2. **One accent, used sparingly.** Azure (`#8fb4f0` dark, `#2f5fb3` light) on: the primary button (one per view),
   active navigation, focus, selection, the streaming caret, the logo summit. Never a background area or a status.
3. **No dots, ever.** Status = icon shape + word. Use `StatusIcon` (`components/ui/badges.tsx`) and `SeverityIcon`
   (`components/findings/severity-icon.tsx`). Lists use `list-dash`, timelines a short tick, separators an en dash
   " – ", grids are lines. `styles/no-dots.test.ts` scans `apps/web/src` and fails on `StatusDot`, `atlas-dot`, dot
   grids, `list-disc`, the middle dot, bullet glyphs and tiny round elements.
4. **Icons.** Atlas concepts → `components/brand/atlas-icons.tsx` (15 outline icons); generic actions → Lucide; AWS
   services → the official AWS icons. Never emoji, never a generic symbol for an AWS service.
5. **Phone first.** Below 768px navigation is the fixed bottom tab bar (`BottomNav`). A table wider than the screen
   goes in an `overflow-x-auto` wrapper that is also `relative` (use `components/ui/table.tsx`); secondary columns
   collapse (`hidden sm:table-cell`). `tests/e2e/mobile.spec.ts` fails above 390px.
6. **Calm motion.** Color/opacity transitions at 160ms; thinking shimmer and caret stop under `prefers-reduced-motion`.

## Chat reply behaviour (like Claude)

The reply streams over SSE (`…/requirements/messages/stream`). The client shows "Atlas is thinking" (shimmer + spark
icon) until the first token, then reveals text at a paced rate (≥110 chars/s, catches a backlog up within 0.25 s) with
a caret; Send turns into Stop (Esc also stops). The final structured state replaces the live text. Details and limits
in ADR-0022. Do not "fake" streaming for non-streaming providers beyond the existing paced reveal.

## Checklist before shipping any UI change

- [ ] `npm run lint && npm run typecheck && npm run test -w @atlas/web` (includes tokens, no-dots, icons tests).
- [ ] Look at it at 390px and 1440px, dark and light (`apps/web/scripts/qa/screenshots.mjs`), not just in code.
- [ ] Status shown with a shape and a word; at most one primary button; identifiers in mono.
- [ ] New icon? Add it to `atlas-icons.tsx` with a test row, not inline SVG.

## Pitfalls we already hit

- An `sr-only` table header (`position: absolute`) escapes an `overflow-x-auto` wrapper that is not `relative`, and
  widens the page: the live knowledge page was 765px wide on a 390px phone (fixed in #143). The 2026-12-11 audit
  reported no overflow, so it did not catch this; `mobile.spec.ts` now creates a document first so a row is present.
- In mobile emulation `clientWidth` can follow the bug. Assert against the fixed phone width (see `mobile.spec.ts`).
- Brand PNGs/SVGs are generated: `CHROME_PATH=/usr/bin/google-chrome node scripts/brand/render-contour-assets.mjs`
  (from `apps/web`) after any token change; commit the regenerated files.

See `references/palette-and-shapes.md` for the token table and the status shape map.
