# Design System — Atlas (monochrome)

**Direction:** premium monochrome developer platform. Vercel's restraint, Linear's simplicity, Stripe-dashboard
precision; no copied interfaces. **Black is the foundation, white the primary contrast, gray creates depth;
color appears only when it communicates meaning.** Decision record: [ADR-0010](adr/0010-monochrome-design-system.md).

## Tokens

Single source: [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css) (`--atlas-*`), mapped to Tailwind utilities in
[`apps/web/src/app/globals.css`](../apps/web/src/app/globals.css). Tailwind's default palette is disabled (`--color-*: initial`), so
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
- The official BeyondStack logo appears unmodified (`apps/web/public/brand/beyondstack-logo-primary-*.svg`) in the landing
  footer as the "A product of BeyondStack" credit.
- **Atlas logo** — the official _Atlas Pipeline_ logo kit ([ADR-0011](adr/0011-atlas-eye-logo-kit.md)): a gold
  eye with teal pipeline/circuit traces, and an "ATLAS / BY BEYONDSTACK" serif wordmark. Text is already outlined.
  - Kit files, unmodified: `apps/web/public/brand/kit/` (color-dark, color-light, white, black, stacked and mark-only
    variants; favicons; app icon; OG image). Usage notes from the kit: [`docs/brand/LOGO_KIT_USAGE.html`](brand/LOGO_KIT_USAGE.html).
  - **Wordmark font:** the "ATLAS" word is set in **Recursive Casual** (Recursive variable font, CASL=1, MONO=0,
    weight 700, OFL), outlined and fitted to the original wordmark box so "— BY BEYONDSTACK —" keeps its
    alignment. Generated lockups (and the OG image) live in `apps/web/public/brand/atlas-logo-*.svg` /
    `atlas-og-image.svg` via `python3 scripts/brand/casual_wordmark.py` (from `apps/web`); the eye mark, tagline and fills are
    unchanged. Kit originals in `apps/web/public/brand/kit/` stay untouched.
  - UI copies: `apps/web/public/brand/atlas-*-tight.svg`, identical artwork with a viewBox that hugs it
    (`node scripts/brand/tighten_logo_kit.mjs` from `apps/web`, run after the wordmark script), so sizes in UI chrome are exact.
  - Component: `components/brand/atlas-logo.tsx` — `variant="lockup" | "stacked" | "mark"`, `height`;
    shows color-dark on the dark theme and color-light on the light theme.
  - Placement: sidebar lockup 40px, mobile top bar 28px, landing header 32px, auth pages stacked 112px,
    404 mark-only 44px. Favicon/apple-touch/OG tags follow the kit's usage notes.
  - The logo is the **only** place gold, gradients and multi-color appear. One-color white/black variants
    exist for print and single-color contexts. No motion on the logo.

## Typography

Instrument Sans 400/500/600 for UI; JetBrains Mono 400/500 for code, identifiers, regions, milestones, ids.
Page title 24/600 −0.02em; section 16/600; body 14/400; labels 12/500 muted. Sentence case.

## Components (`apps/web/src/components/ui`, `apps/web/src/components/workspace`)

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
`theme-color` meta, which can't read CSS variables), no gradients outside the logo, color only in status
dots/demo dot/brand accent (the logo kit is the sole exception), ≤1 primary button per view, mono for identifiers, reduced-motion respected.
