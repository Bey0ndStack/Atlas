# Design System — Atlas (monochrome)

**Direction:** premium monochrome developer platform. Vercel's restraint, Linear's simplicity, Stripe-dashboard
precision; no copied interfaces. **Black is the foundation, white the primary contrast, gray creates depth;
color appears only when it communicates meaning.** Decision record: [ADR-0010](adr/0010-monochrome-design-system.md).

## Tokens

Single source: [`src/styles/tokens.css`](../src/styles/tokens.css) (`--atlas-*`), mapped to Tailwind utilities in
[`src/app/globals.css`](../src/app/globals.css). Tailwind's default palette is disabled (`--color-*: initial`), so
components _cannot_ use non-token colors.

| Token                                          | Dark                                          | Utility                                                     |
| ---------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| `--atlas-bg`                                   | `#050505`                                     | `bg-bg`                                                     |
| `--atlas-sidebar`                              | `#090909`                                     | `bg-sidebar`                                                |
| `--atlas-surface`                              | `#111111`                                     | `bg-surface`                                                |
| `--atlas-elevated` / `--atlas-hover`           | `#181818` / `#1F1F1F`                         | `bg-elevated`, `bg-hover`                                   |
| `--atlas-border` / `-strong` / `-focus`        | `#262626` / `#3F3F46` / `#FAFAFA`             | `border-line`, `border-line-strong`                         |
| `--atlas-text` / `-2` / `-muted` / `-disabled` | `#FAFAFA` / `#A1A1AA` / `#71717A` / `#52525B` | `text-fg`, `text-fg-2`, `text-fg-muted`, `text-fg-disabled` |
| `--atlas-btn-bg` / `-text` / `-hover`          | `#FFFFFF` / `#090909` / `#E4E4E7`             | `bg-btn`, `text-btn-fg`                                     |
| `--atlas-success` / `danger` / `warning`       | `#22C55E` / `#EF4444` / `#F59E0B`             | status dots **only**                                        |
| `--atlas-brand`                                | `#33D6C5`                                     | `bg-brand` — see below                                      |

Light theme overrides the same tokens (`html:not(.dark)`); white surfaces, near-black primary button.
Radii: 4 / 6 / 8px (max). Motion: color/border/background only, 150ms `cubic-bezier(.2,0,0,1)`;
everything respects `prefers-reduced-motion`.

## Brand

- `--atlas-brand` is the exact signal-node teal of the official BeyondStack logo (from the corporate website
  source, `Bey0ndStack/.github`). It is used **only** for: the 2px active-nav indicator, the text caret and
  selection, and one detail per screen (landing eyebrow dot). Never backgrounds, buttons, cards or gradients.
- The official BeyondStack logo appears unmodified (`public/brand/beyondstack-logo-primary-*.svg`) in the landing
  footer as the "A product of BeyondStack" credit.
- **Atlas logo** — black box, holographic Kalam "A", white Kalam "Atlas", "by BeyondStack" in Instrument Sans.
  Shipped as outlined SVG (no Kalam font loaded by the app): `public/brand/atlas-{logo,mark}-{dark,light}.svg`,
  `favicon.svg`, PNG icons; React component `components/brand/atlas-logo.tsx`. The holo gradient on the "A" is the
  only gradient in the product; it shimmers once on load and loops on hover only. Regenerate with
  `python3 scripts/brand/build_logo.py && node scripts/brand/render_icons.mjs`.

## Typography

Instrument Sans 400/500/600 for UI; JetBrains Mono 400/500 for code, identifiers, regions, milestones, ids.
Page title 24/600 −0.02em; section 16/600; body 14/400; labels 12/500 muted. Sentence case.

## Components (`src/components/ui`, `src/components/workspace`)

| Component                                                                                | Notes                                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `Button` / `ButtonLink`                                                                  | primary (white, one per view), secondary, ghost, danger; 32px (36px mobile)                 |
| `KeyValueBadge`                                                                          | split `key │ value` — project header (`cloud │ AWS`)                                        |
| `DemoBadge`                                                                              | dashed border, mono `demo data`, amber dot                                                  |
| `TierBadge`                                                                              | Community → Pro/Team → Enterprise: rising contrast, no color                                |
| `StatusBadge` / `StatusDot`                                                              | the only colored elements; `live` pulse for in-progress                                     |
| `LifecycleStepper`                                                                       | one hairline container, equal segments; done / active / planned from the real project stage |
| `Table`, `THead`, `TH`, `TR`, `TD`                                                       | surface header, 44px rows, hairline dividers, elevated hover                                |
| `Section`, `Divider`, `Alert`, `EmptyState`, `Field`, `Input`, `Textarea`, `Mono`, `Kbd` |                                                                                             |
| `PageHeader`                                                                             | back link, title + badges, description, divider                                             |
| `SidebarNav` / `MobileNav`                                                               | 240px sidebar on ≥768px; top bar + tab row on mobile                                        |

Icons: Tabler outline (`@tabler/icons-react`), monochrome, `aria-hidden` when decorative.

## Layout rules

Prefer whitespace and dividers to containers — don't put everything in a card. Main content max 1200px,
32px padding (16px mobile). Settings use two-column rows. Lists of projects are tables, not card grids.

## Future surfaces (spec, not built)

Architecture canvas: `--atlas-bg` with `--atlas-grid-dot` 20px dot grid, surface nodes with 1px borders,
1px `--atlas-edge` connections, selected node = 1px `--atlas-text` border, inspector in `--atlas-sidebar`.
Terraform editor: `#0A0A0A`, JetBrains Mono 13px, monochrome-leaning syntax theme (keywords `#FAFAFA`,
strings `#D4D4D8`, comments `#52525B`, attributes `#A1A1AA`, numbers `#F59E0B`).

## QA

`node scripts/qa/screenshots.mjs <dir> [light]` captures every implemented screen at 1440px and 390px and
reports horizontal overflow. Checklist before shipping UI: no hex in components (except logo and the
`theme-color` meta, which can't read CSS variables), no gradients except the logo "A", color only in status
dots/demo dot/brand accent, ≤1 primary button per view, mono for identifiers, reduced-motion respected.
