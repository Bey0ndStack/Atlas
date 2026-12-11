# Frontend (apps/web): themes, architecture, performance

This page records how the web app is built and what was measured. Numbers are from real `next build` runs in
this repository (Next.js 15.5.29, webpack, Node 22). Nothing here is estimated.

## Themes

One semantic token set lives in `src/styles/tokens.css` (`--atlas-*`). `globals.css` maps it onto Tailwind
utilities (`bg-surface`, `text-fg-2`, `border-control`, ...). Components never use color literals; a unit test
(`src/styles/tokens.test.ts`) scans `src/` and fails on any hex or `rgb()` outside `tokens.css`. The logo and the
AWS icons are the official unmodified SVG assets in `public/`.

- Dark is `:root, .dark`; light is `html:not(.dark)`. `color-scheme` is set in both blocks and by the
  pre-hydration script, so native controls and scrollbars match.
- Default is the OS preference (`prefers-color-scheme`). The header toggle stores an explicit choice in
  `localStorage["atlas-theme"]`; with no stored choice the app keeps following the OS live, and other tabs sync via
  the `storage` event.
- No flash: `ThemeScript` (`src/components/theme-script.tsx`, constant string in `theme-init.ts`) is a blocking
  inline script in `<head>`. It resolves stored choice, then OS preference, then dark, and sets the `dark` class,
  `data-theme` and `style.colorScheme` before first paint. Verified in headless Chromium with all JS chunks
  blocked: body background is `rgb(12, 13, 12)` for a dark OS and `rgb(250, 250, 247)` for a light OS.
- The toggle is a real `<button>`, operable with Enter and Space (verified). Both icons are in the HTML and CSS
  picks one, so there is no icon flash. Its label ("Switch to light mode" / "Switch to dark mode") is unchanged,
  which the e2e specs rely on.
- Without JavaScript the server-rendered default is dark. `<meta name="theme-color">` follows the OS, not the
  toggle (a meta tag cannot read the stored choice); a unit test keeps those two values equal to `--atlas-bg`.

### CSP

The app sends no `Content-Security-Policy` today. When one is added, the theme script is a fixed string, so it can
be allowed by hash (`'sha256-...'`, computed in `theme-init.test.ts` from `THEME_SCRIPT`) or by nonce, without
`unsafe-inline`. Next's own inline bootstrap scripts need their own nonce or hash too; adding the policy is not
done here and is unverified.

### Contrast (WCAG 2.2 AA), enforced by tests

`tokens.test.ts` parses `tokens.css` and checks 97 pairs per run in both themes:

- Text (4.5:1): `text`, `text-2`, `text-muted`, accent text, success, danger and warning on `bg`, `sidebar`,
  `surface` and `elevated`; `text`/`text-2` on hover rows; the primary button label at rest and on hover; status
  text on its own tinted background.
- Non-text (3:1): focus ring, brand, canvas edges and the new `--atlas-control-border` (inputs, selects) on every
  surface; the primary button against the page by fill or edge.
- Parity: every dark token has a light value.
- Plain `--atlas-border` / `--atlas-border-strong` are decorative dividers and are intentionally not held to 3:1.
  Disabled text (`text-disabled`) is exempt under WCAG.

Failures found in the previous tokens and fixed: dark muted text on elevated was 4.21:1 (now 4.92); in light the
accent text, success, danger and warning tokens were 4.10-4.47:1 on `elevated` (now 5.2-5.6); canvas connectors
were 1.9:1 (now >= 3.1); input borders were about 1.2:1 (now `control-border`, >= 3.1).

Color is never the only signal: finding severity is a dot plus a text label (the label was hidden on mobile and now
shows), the canvas finding badge shows `!` (blocking) or `?` (review) next to the count, and status badges always
carry text.

### Accessibility basics

- `:focus-visible` draws a token ring everywhere, plus a transparent 2px outline that Windows high-contrast mode
  paints (it ignores `box-shadow`).
- `prefers-reduced-motion: reduce` removes transitions, animations (including the live status pulse) and smooth
  scrolling.

## Architecture

- Server components by default. `"use client"` is only on interactive leaves (forms, designer, explorer, nav). The
  theme script and project/org layouts are server components.
- Code is colocated per feature under `src/components/<feature>/` (designer, findings, architecture, rules,
  knowledge, requirements) with shared primitives in `components/ui`. There are no barrel files in `src/`.
- Lazy loading with `next/dynamic` / dynamic `import()`:
  - Designer (React Flow, catalog, draw.io importer): `designer/designer-lazy.tsx`, `ssr: false`, placeholder
    reserves the canvas height (no layout shift).
  - `html-to-image`: imported inside `exportDiagram` only when someone exports.
  - Related documentation in findings (and the zod code behind the knowledge query): `findings/related-docs.tsx`,
    loaded when a finding is expanded.
  - The Terraform viewer is a plain `<pre>` with no heavy dependency (7.7 kB route chunk), so it is not split;
    splitting it would add a request waterfall for no saving.
- `next.config.ts`: `experimental.optimizePackageImports: ["lucide-react", "@xyflow/react"]`.
- The `@atlas/domain` barrel is one CommonJS graph (zod, XML parser, catalog, every rule, Terraform generator) with
  an exports map that only exposes the barrel, so any client import of a value from it pulled everything (about
  780 kB uncompressed) into routes like Rules and Findings. Client code that needs one small module deep-imports it
  as `@atlas/domain-dist/<path>` (webpack alias in `next.config.ts`, `paths` in `tsconfig.json`, alias in
  `vitest.config.mts`). Type-only imports still come from `@atlas/domain` and are erased. Used for
  `requirements/fields`, `knowledge/knowledge`, `ir/catalog`, `architecture/scoring`, `architecture/combine`.
  Follow-up for the domain owners (not touched here): subpath `exports` and an ESM/`sideEffects: false` build would
  make the alias unnecessary.

## Performance

- Fonts: `next/font/local` with `display: "swap"`. Next generates size-adjusted fallback faces
  (`size-adjust`, `ascent-override`, `descent-override` are present in the built CSS for both families), so the
  swap does not shift layout. JetBrains Mono is no longer preloaded (it is secondary text); the UI face still is.
  Not measured: CLS from real traffic. Only the generated CSS was inspected.
- Streaming: `app/w/[org]/loading.tsx` (existing) covers the workspace; new
  `projects/[project]/loading.tsx` keeps the project header and tabs on screen while a tab loads.
- Canvas: node components are `memo`, `nodeTypes` is module-level, handlers are `useCallback`. Selecting a node now
  replaces only the nodes whose `selected` flag changed instead of rebuilding every node object.
- Images: the only raster `<img>`s are theme-swapped logos; they are lazy with `decoding="async"` and explicit
  dimensions (the hidden theme variant no longer downloads eagerly). The Atlas logo is inline SVG.
- Static assets: `/_next/static` is already immutable. Unfingerprinted `public/` files (brand, icons, favicons, OG
  image) now send `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`.

### First Load JS per route (kB, as printed by `next build`)

"Before" is commit `253d715` (base of this branch), rebuilt in a clean worktree on the same machine. "After" is
this branch. Shared-by-all stays 103 kB.

| Route                                                                         | Before | After |          Change |
| ----------------------------------------------------------------------------- | -----: | ----: | --------------: |
| `/`                                                                           |    118 |   119 |              +1 |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email` |    120 |   121 |              +1 |
| `/w/[org]`                                                                    |    108 |   108 |               0 |
| `/w/[org]/projects`                                                           |    108 |   108 |               0 |
| `/w/[org]/projects/new`                                                       |    120 |   121 |              +1 |
| `/w/[org]/settings`                                                           |    120 |   120 |               0 |
| `/w/[org]/knowledge`                                                          |    125 |   126 |              +1 |
| `/w/[org]/rules`                                                              |    312 |   124 |            -188 |
| `/w/[org]/projects/[project]` (overview)                                      |    311 |   129 |            -182 |
| `/w/[org]/projects/[project]/findings`                                        |    310 |   128 |            -182 |
| `/w/[org]/projects/[project]/architecture`                                    |    312 |   255 |             -57 |
| `/w/[org]/projects/[project]/design`                                          |    413 |   107 | -306 (see note) |
| `/w/[org]/projects/[project]/decisions`                                       |    121 |   122 |              +1 |
| `/w/[org]/projects/[project]/terraform`                                       |    123 |   123 |               0 |

Notes:

- Designer: the 306 kB is not saved, it is deferred. The designer chunks are about 303 kB gzip (my own `gzip -6`
  of the loadable-manifest files; Next's numbers use its own method) and load after the page shell. The page is
  interactive sooner and the canvas placeholder holds its space, but total bytes for someone who opens the
  designer are about the same.
- Findings keeps the related-documentation code (about 105 kB gzip including the shared zod chunk) out of the
  first load; it downloads when a finding is expanded.
- Architecture still carries about 135 kB of route code because it needs the catalog, scoring and layer constants,
  which live in domain modules that import zod and the rule registry.
- The +1 kB on the landing, auth and a few other pages is the rewritten theme toggle (`useSyncExternalStore`,
  storage and media-query listeners).
- Not measured: runtime metrics (LCP, INP, CLS), server render time, or total transferred bytes with compression.

## Verification

- `npm run typecheck`, `npm run lint`, web unit tests (145) pass.
- Playwright e2e against a local Postgres 16 + pgvector, the API (fixture AI mode) and the dev web server: all
  four specs pass (designer, m5 including the light-theme pass, journey including the theme toggle, requirements).
  The e2e config pins `colorScheme: "dark"` because the app now follows the OS and the specs were written against
  the old dark default.
- Screenshots: `/tmp/ui-shots` (landing, login, projects, project overview, designer, findings, findings on a
  390px phone; light and dark; 1440x900). Not committed.
