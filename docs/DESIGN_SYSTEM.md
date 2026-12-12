# Design System – Atlas (Contour Calm)

**Direction:** a precise developer tool that is easy to sit in for hours. Cool slate surfaces, soft off-white type
and **one calm azure accent** for the single primary action, active navigation, focus and selection. Status colors
appear only for real status, are muted, and are always paired with an icon shape – there are no dots anywhere.
Decision records: [ADR-0023](adr/0023-ui-components-pass.md) (Select, buttons, card tables, Activity page, tabs, chat),
[ADR-0021](adr/0021-contour-calm.md) (palette, no dots, mobile bottom bar),
[ADR-0018](adr/0018-contour-identity.md) (logo geometry, typeface), [ADR-0010](adr/0010-monochrome-design-system.md)
(token structure and restraint), [ADR-0017](adr/0017-official-aws-icons-and-lucide.md) (icons).

## Tokens

Single source: [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css) (`--atlas-*`), mapped to Tailwind utilities in
[`apps/web/src/app/globals.css`](../apps/web/src/app/globals.css). Tailwind's default palette is disabled (`--color-*: initial`), so
components _cannot_ use non-token colors.

| Token                                          | Dark                                          | Light                                         | Utility                                                     |
| ---------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| `--atlas-bg` / `-sidebar`                      | `#14171B` / `#181B20`                         | `#FAFBFC` / `#F3F5F8`                         | `bg-bg`, `bg-sidebar`                                       |
| `--atlas-surface` / `-elevated` / `-hover`     | `#1C2025` / `#23282E` / `#2A3037`             | `#EEF1F5` / `#E7EBF0` / `#DFE4EA`             | `bg-surface`, `bg-elevated`, `bg-hover`                     |
| `--atlas-border` / `-strong` / `-control`      | `#2A2F36` / `#3A414A` / `#6B7480`             | `#DDE2E8` / `#C4CCD5` / `#7A838F`             | `border-line`, `border-line-strong`                         |
| `--atlas-text` / `-2` / `-muted` / `-disabled` | `#E6E9ED` / `#AEB5BF` / `#8F97A3` / `#596069` | `#171A1F` / `#464D57` / `#596170` / `#A3AAB4` | `text-fg`, `text-fg-2`, `text-fg-muted`, `text-fg-disabled` |
| `--atlas-btn-bg` / `-text` / `-hover`          | `#8FB4F0` / `#0D1829` / `#A4C3F5`             | `#2F5FB3` / `#FFFFFF` / `#264F98`             | `bg-btn`, `text-btn-fg`                                     |
| `--atlas-success` / `danger` / `warning`       | `#62C08F` / `#EC7479` / `#DEAA4D`             | `#1B7448` / `#B3303A` / `#855300`             | status only                                                 |
| `--atlas-brand` / `--atlas-accent-text`        | `#8FB4F0` / `#9DBDF2`                         | `#2F5FB3` / `#2A559F`                         | `bg-brand`, `text-accent`                                   |
| `--atlas-border-focus` / `-focus-halo`         | `#8FB4F0` / 20% azure                         | `#2F5FB3` / 18% azure                         | focus rings                                                 |
| `--atlas-grid-line` / `--atlas-edge`           | `#1F242A` / `#6B7480`                         | `#E7EBF0` / `#7A838F`                         | canvas                                                      |

Every text/background pair that components use is asserted against WCAG 2.2 AA in
[`tokens.test.ts`](../apps/web/src/styles/tokens.test.ts) (98 assertions across both themes); a token change that
drops below 4.5:1 for text or 3:1 for controls fails the build.
Radii: 6 / 8 / 12px. Elevation: one hairline card shadow (`--atlas-shadow-card`) and one overlay shadow. Motion:
color/border/background/opacity only, 160ms `cubic-bezier(.2,0,0,1)`; the thinking shimmer and the streaming caret
stop under `prefers-reduced-motion`. Body line height 1.55.

## Brand

- **Logo – Contour mark:** an "A" of three map contour lines rising to a summit; the innermost line is the azure accent.
  Component `components/brand/atlas-logo.tsx` (`ContourMark`, `AtlasLogo variant="lockup" | "stacked" | "mark"`,
  `height` = mark size) draws it inline on theme tokens. Wordmark "Atlas" in Schibsted Grotesk 600, −0.035em,
  with "by BeyondStack" in muted text. Guide: [`docs/brand/CONTOUR.md`](brand/CONTOUR.md).
- **Static assets** (favicon SVG/PNG, apple-touch, 512 icon, logo PNGs, OG image, mark SVGs) are generated:
  `node scripts/brand/render-contour-assets.mjs` from `apps/web` (set `CHROME_PATH` if Playwright's Chromium is
  not installed).
- **Accent use:** azure appears only on the primary button (one per view), the active navigation indicator, focus
  rings, selection, the streaming caret, and small brand details (logo summit, the landing illustration's approval
  mark). Never as a background area, a card, a gradient, or a status color.
- **Icons:** the Atlas icon set (`components/brand/atlas-icons.tsx`, 15 outline icons for Atlas's own concepts)
  plus Lucide and the official AWS icons. See [`docs/brand/ICONS.md`](brand/ICONS.md).
- **No dots.** Status and severity are shapes (`StatusIcon`, `SeverityIcon`), lists use a dash (`list-dash`),
  timelines a short tick, separators an en dash " – ", grids are lines. `styles/no-dots.test.ts` enforces it.
- The BeyondStack corporate logo appears unmodified in the landing footer as the "A product of BeyondStack" credit.
- Landing lifecycle showcase (`components/brand/lifecycle-showcase.tsx`): one card per stage with an isometric
  illustration on theme tokens, using the official AWS Architecture Icons and the Terraform mark. Stage names,
  descriptions and availability come from `lib/lifecycle.ts`; there are no status badges, so planned stages say so in their description, use dashed borders; the Terraform card
  shows a short sample labelled "main.tf – example", not generated output.
- Landing illustration (`components/brand/hero-contour.tsx`): contour lines under a small architecture with the
  official AWS icons and a "0 blocking – approved" result. It illustrates the idea; it is not a screenshot.

## Typography

Schibsted Grotesk 400/500/600/700 (OFL) for UI and the wordmark; JetBrains Mono 400/500 for code, identifiers,
regions, milestones, ids. Page title 24/600 −0.02em; section 16/600; body 14/400; labels 12/500 muted;
display (landing) 48/600 −0.03em. Sentence case.

## Components (`apps/web/src/components/ui`, `apps/web/src/components/workspace`)

| Component                                                                                                | Notes                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button` / `ButtonLink`                                                                                  | primary (azure with lit edge, hover sheen and glow; one per view; neutral when disabled), secondary, ghost, danger; 32px (36px mobile); `atlas-btn-nudge` moves an arrow icon on hover |
| `Select`                                                                                                 | the only dropdown (ARIA select-only combobox, portal menu, icons/hints, typeahead); never a native `<select>`                                                                          |
| `Tabs`                                                                                                   | WAI-ARIA tabs: `underline` for pages, `segmented` for switches inside a panel                                                                                                          |
| `Card`                                                                                                   | titled card for side information (recent activity, properties, settings sections)                                                                                                      |
| `ProjectList`, `ActivityFeed`                                                                            | project rows with a stage icon tile; timeline with an icon per event kind, grouped by day                                                                                              |
| `KeyValueBadge`                                                                                          | split `key │ value` — project header (`cloud │ AWS`)                                                                                                                                   |
| `DemoBadge`                                                                                              | dashed border, mono `demo data`, alert icon                                                                                                                                            |
| `TierBadge`                                                                                              | plan chip with a plan icon (Sprout, Zap, Users, Building2); Enterprise inverted                                                                                                        |
| `StatusBadge` / `StatusIcon`                                                                             | the only colored elements; shape per state (check, octagon, triangle, dashed circle); `live` = spinning arc                                                                            |
| `LifecycleStepper`                                                                                       | one hairline container, equal segments; done / active / planned from the real project stage                                                                                            |
| `Table`, `THead`, `TH`, `TR`, `TD`                                                                       | rounded card, small-caps header band, 56px rows (48px dense), hairline dividers, accent edge on hover                                                                                  |
| `Section`, `Divider`, `Alert` (icon per tone), `EmptyState`, `Field`, `Input`, `Textarea`, `Mono`, `Kbd` |                                                                                                                                                                                        |
| `PageHeader`                                                                                             | back link, title + badges, description, divider                                                                                                                                        |
| `SidebarNav` / `BottomNav`                                                                               | 240px sidebar on ≥768px; fixed bottom tab bar (5 items, safe-area padding) on mobile                                                                                                   |

Icons ([ADR-0017](adr/0017-official-aws-icons-and-lucide.md)):

- **Interface:** Lucide (`lucide-react`) only, monochrome (`currentColor`), `strokeWidth` 1.75–2, `aria-hidden`
  when decorative. Tabler was removed in session 7.
- **AWS services:** official AWS Architecture Icons (`public/icons/aws/`, `AwsIcon` in `components/designer/icons.tsx`)
  on the canvas, palette and resource lists — never a generic symbol or emoji. Always paired with a text label.
- **Technology marks:** `TechLogo` (`components/brand/tech-logo.tsx`) for AWS, Terraform, GitHub, Docker,
  Kubernetes, with dark/light variants (`.dark-only` / `.light-only`).
- **Findings severity** uses `SeverityIcon` (critical octagon, high triangle, medium circle-alert, low arrow-down,
  info) in the status colors (critical/high danger, medium warning, low/info muted) and an outlined "Blocking" tag;
  severity is always written out, never color or shape alone.

## Layout rules

Prefer whitespace and dividers to containers — don't put everything in a card. Main content max 1200px,
32px padding (16px mobile). Settings use two-column rows. Lists of projects are rows (`ProjectList`), not card grids.
A project's overview stays about the work; its history is the Activity tab and Details/Archive are the Settings tab.
Scrollbars are thin and themed (`globals.css`).

## Mobile (below 768px)

Fixed bottom tab bar with the five main destinations; the header keeps the logo and account menu; `main` has bottom
padding for the bar. Tables that can be wider than the screen sit in an `overflow-x-auto` wrapper that is also
`relative` (`Table` does this; an `sr-only` header otherwise escapes the wrapper and widens the page – the cause of
the 765px bug on a 390px phone). Secondary columns collapse (`hidden sm:table-cell`) and their value moves under the
name. Project tabs scroll with a fade mask at the right edge. `tests/e2e/mobile.spec.ts` fails on any horizontal
overflow at 390px.

## Chat reply

Streamed text appears at a paced rate (never in flashes), with a caret at the live end; before the first token a
shimmering "Atlas is thinking" line with the spark icon; Send becomes Stop (Esc also stops). See
[ADR-0022](adr/0022-streaming-chat-replies.md).

## Architecture canvas (built, M4–M5)

`--atlas-bg` with a `--atlas-grid-line` 32px line grid, surface nodes with 1px borders and the official AWS icon,
1px `--atlas-edge` connections (arrowheads follow the edge token), selected node = 1px `--atlas-text` border,
finding-count badge colored by the worst severity, minimap and edge labels from tokens, so the canvas follows the
light theme (`html:not(.dark)`). Inspector in `--atlas-sidebar`.

## Future surfaces (spec, not built)

Terraform editor: `#0A0A0A`, JetBrains Mono 13px, monochrome-leaning syntax theme (keywords `#FAFAFA`,
strings `#D4D4D8`, comments `#52525B`, attributes `#A1A1AA`, numbers `#F59E0B`).

## QA

`node scripts/qa/screenshots.mjs <dir> [light]` (from `apps/web`) captures every implemented screen at 1440px and 390px and
reports horizontal overflow. Checklist before shipping UI: no hex in components (except the
`theme-color` meta, which can't read CSS variables), no gradients, azure only in the accent roles listed under Brand,
status colors only for status and always with an icon, no dots (the test enforces it), ≤1 primary button per view,
mono for identifiers, reduced-motion respected, no horizontal overflow at 390px.
