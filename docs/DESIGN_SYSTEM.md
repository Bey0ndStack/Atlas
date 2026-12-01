# Design System — Atlas (Contour)

**Direction:** a precise developer platform with one confident accent. Warm graphite surfaces, off-white type,
and **Contour lime** for the single primary action, active navigation, focus and selection. Status colors appear
only for real status and are kept apart from the accent. Decision records: [ADR-0018](adr/0018-contour-identity.md)
(identity), [ADR-0010](adr/0010-monochrome-design-system.md) (token structure and restraint),
[ADR-0017](adr/0017-official-aws-icons-and-lucide.md) (icons).

## Tokens

Single source: [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css) (`--atlas-*`), mapped to Tailwind utilities in
[`apps/web/src/app/globals.css`](../apps/web/src/app/globals.css). Tailwind's default palette is disabled (`--color-*: initial`), so
components _cannot_ use non-token colors.

| Token                                             | Dark                                          | Light                                         | Utility                                                     |
| ------------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| `--atlas-bg` / `-sidebar`                         | `#0C0D0C` / `#101110`                         | `#FAFAF7` / `#F3F4EF`                         | `bg-bg`, `bg-sidebar`                                       |
| `--atlas-surface` / `-elevated` / `-hover`        | `#151715` / `#1B1E1B` / `#232723`             | `#EFF0EA` / `#E8EAE2` / `#E1E3DA`             | `bg-surface`, `bg-elevated`, `bg-hover`                     |
| `--atlas-border` / `-strong` / `-focus`           | `#262A25` / `#3A3F38` / `#C6F432`             | `#DCDED5` / `#C3C6BA` / `#4F7A00`             | `border-line`, `border-line-strong`                         |
| `--atlas-text` / `-2` / `-muted` / `-disabled`    | `#EDEEE9` / `#A6AA9F` / `#7C8176` / `#545950` | `#121411` / `#4B4F45` / `#666B5F` / `#A5A99D` | `text-fg`, `text-fg-2`, `text-fg-muted`, `text-fg-disabled` |
| `--atlas-btn-bg` / `-text` / `-hover` / `-border` | `#C6F432` / `#141A03` / `#D5FB5E` / none      | `#C6F432` / `#141A03` / `#B6E620` / `#5F8F00` | `bg-btn`, `text-btn-fg`, `border-btn-border`                |
| `--atlas-success` / `danger` / `warning`          | `#3DD68C` / `#F2555A` / `#F5A524`             | `#12804B` / `#D02B30` / `#9A5B00`             | status only                                                 |
| `--atlas-brand` / `--atlas-accent-text`           | `#C6F432` / `#C6F432`                         | `#5F8F00` / `#4F7A00`                         | `bg-brand`, `text-accent`                                   |
| `--atlas-grid-dot` / `--atlas-edge`               | `#1F231E` / `#3F453D`                         | `#D8DACF` / `#B9BCAF`                         | canvas                                                      |

Contrast (WCAG 2.2): body 16.7:1 dark / 17.7:1 light; secondary ≥ 8:1; muted ≥ 4.5:1 on background and surface;
button text on lime 13.9:1; status text ≥ 4.7:1. The lime button edge on the light page is 3.7:1 (non-text 3:1).
Radii: 4 / 6 / 8px (max). Motion: color/border/background only, 150ms `cubic-bezier(.2,0,0,1)`;
everything respects `prefers-reduced-motion`.

## Brand

- **Logo — Contour mark:** an "A" of three map contour lines rising to a summit; the innermost line is lime.
  Component `components/brand/atlas-logo.tsx` (`ContourMark`, `AtlasLogo variant="lockup" | "stacked" | "mark"`,
  `height` = mark size) draws it inline on theme tokens. Wordmark "Atlas" in Schibsted Grotesk 600, −0.035em,
  with "by BeyondStack" in muted text. Guide: [`docs/brand/CONTOUR.md`](brand/CONTOUR.md).
- **Static assets** (favicon SVG/PNG, apple-touch, 512 icon, logo PNGs, OG image, mark SVGs) are generated:
  `node scripts/brand/render-contour-assets.mjs` from `apps/web` (set `CHROME_PATH` if Playwright's Chromium is
  not installed).
- **Accent use:** lime appears only on the primary button (one per view), the active navigation indicator, focus
  rings, selection, the caret, and small brand details (eyebrow dot, logo summit, the landing illustration's
  approval mark). Never as a background area, a card, a gradient, or a status color.
- The BeyondStack corporate logo appears unmodified in the landing footer as the "A product of BeyondStack" credit.
- Landing lifecycle showcase (`components/brand/lifecycle-showcase.tsx`): one card per stage with an isometric
  illustration on theme tokens, using the official AWS Architecture Icons and the Terraform mark. Stage names,
  descriptions and availability come from `lib/lifecycle.ts`; there are no status badges, so planned stages say so in their description, use dashed borders; the Terraform card
  shows a short sample labelled "main.tf · example", not generated output.
- Landing illustration (`components/brand/hero-contour.tsx`): contour lines under a small architecture with the
  official AWS icons and a "0 blocking · approved" result. It illustrates the idea; it is not a screenshot.

## Typography

Schibsted Grotesk 400/500/600/700 (OFL) for UI and the wordmark; JetBrains Mono 400/500 for code, identifiers,
regions, milestones, ids. Page title 24/600 −0.02em; section 16/600; body 14/400; labels 12/500 muted;
display (landing) 48/600 −0.03em. Sentence case.

## Components (`apps/web/src/components/ui`, `apps/web/src/components/workspace`)

| Component                                                                                | Notes                                                                                             |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `Button` / `ButtonLink`                                                                  | primary (lime, one per view; neutral when disabled), secondary, ghost, danger; 32px (36px mobile) |
| `KeyValueBadge`                                                                          | split `key │ value` — project header (`cloud │ AWS`)                                              |
| `DemoBadge`                                                                              | dashed border, mono `demo data`, amber dot                                                        |
| `TierBadge`                                                                              | Community → Pro/Team → Enterprise: rising contrast (Enterprise inverted), no accent color         |
| `StatusBadge` / `StatusDot`                                                              | the only colored elements; `live` pulse for in-progress                                           |
| `LifecycleStepper`                                                                       | one hairline container, equal segments; done / active / planned from the real project stage       |
| `Table`, `THead`, `TH`, `TR`, `TD`                                                       | surface header, 44px rows, hairline dividers, elevated hover                                      |
| `Section`, `Divider`, `Alert`, `EmptyState`, `Field`, `Input`, `Textarea`, `Mono`, `Kbd` |                                                                                                   |
| `PageHeader`                                                                             | back link, title + badges, description, divider                                                   |
| `SidebarNav` / `MobileNav`                                                               | 240px sidebar on ≥768px; top bar + tab row on mobile                                              |

Icons ([ADR-0017](adr/0017-official-aws-icons-and-lucide.md)):

- **Interface:** Lucide (`lucide-react`) only, monochrome (`currentColor`), `strokeWidth` 1.75–2, `aria-hidden`
  when decorative. Tabler was removed in session 7.
- **AWS services:** official AWS Architecture Icons (`public/icons/aws/`, `AwsIcon` in `components/designer/icons.tsx`)
  on the canvas, palette and resource lists — never a generic symbol or emoji. Always paired with a text label.
- **Technology marks:** `TechLogo` (`components/brand/tech-logo.tsx`) for AWS, Terraform, GitHub, Docker,
  Kubernetes, with dark/light variants (`.dark-only` / `.light-only`).
- **Findings severity** uses the status dot colors (critical/high danger, medium warning, low/info muted) and an
  outlined "Blocking" tag; severity is always written out, never color alone.

## Layout rules

Prefer whitespace and dividers to containers — don't put everything in a card. Main content max 1200px,
32px padding (16px mobile). Settings use two-column rows. Lists of projects are tables, not card grids.

## Architecture canvas (built, M4–M5)

`--atlas-bg` with a `--atlas-grid-dot` 20px dot grid, surface nodes with 1px borders and the official AWS icon,
1px `--atlas-edge` connections (arrowheads follow the edge token), selected node = 1px `--atlas-text` border,
finding-count badge colored by the worst severity, minimap and edge labels from tokens, so the canvas follows the
light theme (`html:not(.dark)`). Inspector in `--atlas-sidebar`.

## Future surfaces (spec, not built)

Terraform editor: `#0A0A0A`, JetBrains Mono 13px, monochrome-leaning syntax theme (keywords `#FAFAFA`,
strings `#D4D4D8`, comments `#52525B`, attributes `#A1A1AA`, numbers `#F59E0B`).

## QA

`node scripts/qa/screenshots.mjs <dir> [light]` (from `apps/web`) captures every implemented screen at 1440px and 390px and
reports horizontal overflow. Checklist before shipping UI: no hex in components (except the
`theme-color` meta, which can't read CSS variables), no gradients, lime only in the accent roles listed under Brand,
status colors only for status, ≤1 primary button per view, mono for identifiers, reduced-motion respected.
