---
name: atlas-design
description: This skill should be used when working on how Atlas by BeyondStack looks and feels — "Atlas design system", "colors", "palette", "icons", "logo", "brand", "dropdown / select", "buttons", "tables look bad", "history / activity layout", "search bar", "scrollbar", "plan badge", "chat look", "remove the dots", "status indicator", "mobile layout", "bottom nav", "table overflows on phone", "chat reply animation / streaming UI", "is this component on-brand", or before adding or restyling any Atlas UI.
---

# Atlas design rules (Contour Calm + component pass)

Decisions: ADR-0021 (palette, no dots, mobile), ADR-0022 (streaming chat), **ADR-0023 (components: Select, buttons,
card tables, Activity page, tabs, chat)**. Full tokens and component list: `docs/DESIGN_SYSTEM.md`; brand:
`docs/brand/CONTOUR.md`, `docs/brand/ICONS.md`. Reply to the owner in Egyptian Arabic. The component catalogue with
usage and do/don't is in `references/components.md`; to review or ship a UI change use the `atlas-ui-review` skill.

## The rules (each one is enforced by a test or a lint, so a violation fails CI)

1. **Tokens only.** Colors, shadows and gradients come from `apps/web/src/styles/tokens.css` (`--atlas-*`) through
   Tailwind utilities (`bg-surface`, `text-fg-2`, `border-line`, `bg-brand`) or `var(--atlas-…)`. No hex and no
   `rgba(` in components or `globals.css`; if a shadow needs a colour, add a token with a dark and a light value.
   `tokens.test.ts` checks 98 WCAG pairs and scans the source for literals.
2. **One accent, used sparingly.** Azure (`#8fb4f0` dark, `#2f5fb3` light) on the primary button (one per view),
   active navigation, focus, selection, the streaming caret, the logo summit, and tinted chips. Never a large area.
3. **No dots, ever.** Status = icon shape + word (`StatusIcon`, `StatusBadge`, `SeverityIcon`). Lists use
   `list-dash`, separators an en dash. `styles/no-dots.test.ts` fails on `StatusDot`, dot grids, `list-disc`, the middle
   dot, bullet glyphs and tiny round elements. Progress bars and pills are fine; a 6px circle is not.
4. **Icons.** Atlas concepts → `components/brand/atlas-icons.tsx`; generic actions → Lucide; AWS services → official
   AWS icons. Never emoji.
5. **No native `<select>`.** Use `components/ui/select.tsx` (themed, keyboard-complete, portal menu). In E2E use
   `tests/e2e/select.ts` (`choose`, `optionLabels`); `selectOption` does not work on it.
6. **Buttons** come from `components/ui/button.tsx` (`.atlas-btn*` in `globals.css`): one primary per view; icon
   buttons need `aria-label`; arrow icons get `atlas-btn-nudge`. Do not hand-roll a button with utility classes.
7. **Tables are cards.** `components/ui/table.tsx` (rounded card, small-caps header band, 56px rows). Lists of
   projects are rows (`ProjectList`). A raw `<table>` with `border-line rounded-lg` is the old look.
8. **Phone first.** Below 768px navigation is the bottom tab bar. Every grid that holds long text needs
   `grid-cols-[minmax(0,1fr)]` (or `min-w-0` on the item), otherwise one long line widens the page (found on the chat
   in this pass). Wide tables sit in `Table` (relative + overflow-x-auto). `tests/e2e/mobile.spec.ts` fails above 390px.
9. **Layout.** A project's overview is about the work; history is the Activity tab (grouped by day), Details and
   Archive are the Settings tab. Dense pages split into `Tabs` instead of stacking everything (Knowledge: Ask and
   search | Sources). Do not add a long right-hand column that leaves the left half empty.
10. **Calm motion.** 160ms color/opacity transitions; button sheen, lift, thinking shimmer and caret stop under
    `prefers-reduced-motion`.

## Chat reply behaviour (like Claude)

SSE streaming (`…/requirements/messages/stream`): "Atlas is thinking" shimmer, paced reveal (≥110 chars/s) with a
caret, Send becomes Stop (Esc stops). Layout (ADR-0023): taller card, avatar + revision header, bubbles only for the
user, starter prompts in the empty state, composer is one rounded container with the send button inside, open
questions in a tinted strip. Keep `aria-label` "Message", button names "Send"/"Stop", `role="log"` (E2E depends on them).

## Pitfalls we already hit

- `--radius-*: initial` in `globals.css` removes Tailwind's `xl`/`2xl` radii; they exist again only because ADR-0023
  added `--atlas-radius-xl/2xl`. A class that "does nothing" is often a removed theme key.
- An `sr-only` table header escapes an `overflow-x-auto` wrapper that is not `relative` (765px page on a phone).
- In mobile emulation `clientWidth` follows the bug; assert against the fixed phone width.
- A populated chat on a phone is not covered by `mobile.spec.ts` (needs AI messages); look at a screenshot.
- Brand PNGs/SVGs are generated: `CHROME_PATH=/usr/bin/google-chrome node scripts/brand/render-contour-assets.mjs`.
- `ATLAS_KNOWLEDGE_WORKER="off"` in a local `.env` keeps knowledge documents "Queued" forever and fails the E2E
  knowledge step; export `ATLAS_KNOWLEDGE_WORKER=on` for E2E.

See `references/palette-and-shapes.md` for tokens and status shapes, `references/components.md` for the catalogue.
