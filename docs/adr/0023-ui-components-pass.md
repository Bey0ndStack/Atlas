# ADR-0023: Component pass – themed Select, new buttons, card tables, Activity page, knowledge tabs, chat redesign

**Status:** Accepted – 2026-12-12 – Builds on [ADR-0021](0021-contour-calm.md) (palette and rules stay; shapes and
surfaces change) and [ADR-0022](0022-streaming-chat-replies.md).

## Context

After the Contour Calm palette shipped, the owner reviewed the live app and listed what still looked unfinished:
the browser's native dropdowns, plain tables, a project history that filled a whole column and left a large empty
area beside it, flat buttons, a bare search box, a plain "Community" badge, the browser's heavy scrollbars, and a
chat that felt cramped. The same palette and restraint were to be kept; only the shapes and layout change.

## Decision

- **No native `<select>`.** `components/ui/select.tsx` is an ARIA 1.2 select-only combobox: portal menu (never
  clipped by a card), flips above near the bottom, check mark, optional icon and hint per option, arrow keys, Home/End,
  PageUp/PageDown, typeahead, Escape, Tab closes, `aria-activedescendant`, hidden input when `name` is given. The pure
  navigation logic lives in `lib/select-nav.ts` with unit tests. E2E uses `tests/e2e/select.ts` (`choose`, `optionLabels`).
- **Buttons.** `.atlas-btn*` classes in `globals.css`: a lit top edge, a soft top light and a hover sheen sweep on the
  primary button, a lift on hover, a glow in the accent colour, a press state, and a neutral disabled state. This
  relaxes the "no gradients" rule of ADR-0021 for the primary button only (light on top of the accent fill, no new
  colours). All shadow and gradient colours are tokens (`--atlas-btn-*`, `--atlas-highlight*`, `--atlas-seg-shadow`),
  so `tokens.test.ts` still forbids literals in components. Reduced motion removes the sweep and the lift.
- **Tables are cards.** `Table` is a rounded bordered card with a quiet small-caps header band, 56px rows (48px for
  dense lists), hairline dividers and an accent edge on the hovered row. The project list is a list of rows
  (`ProjectList`) with a stage icon tile, not a table. Radius tokens `--atlas-radius-xl` (14px) and
  `--atlas-radius-2xl` (20px) were added because the theme had removed Tailwind's `xl` and `2xl` radii.
- **Chips.** `StatusBadge` is a tinted pill with its status icon; `TierBadge` is a plan chip with a plan icon
  (Sprout, Zap, Users, Building2) – still no dots.
- **Scrollbars.** Thin, themed (`scrollbar-width: thin; scrollbar-color`), with a WebKit fallback.
- **History has its own page.** The project overview shows a compact "Recent activity" card (5 events) and a
  "Properties" card; the full history is the **Activity** tab, grouped by day with an icon per event kind. Details and
  Archive moved to a **Settings** tab. This removes the long right-hand column that left the left half empty.
- **Knowledge page is two tabs.** "Ask and search" (command-style search bar: scope select, Search/Ask switch, `/`
  shortcut, example chips, answer and passage cards) and "Sources" (filter, themed type select, add document, sources
  table). The stat strip stays above both. The `Tabs` component (`components/ui/tabs.tsx`) implements the WAI-ARIA
  tabs pattern.
- **Chat.** A taller card (`min(46rem, 100dvh − 10rem)`), a header with the analyst avatar and revision, assistant
  replies without a border and with an avatar, user messages as accent-tinted bubbles, an empty state with starter
  prompts that fill the composer, and a composer that is one rounded container with the send/stop button inside it.
  The requirements list became section cards ("n of m"), value chips, a progress bar, and edit/approve/reject
  buttons that appear on hover or focus (always visible on touch).

## Consequences

- Every dropdown looks and behaves the same in light and dark; nothing in the app depends on the operating system's
  select popup. A new native `<select>` in review should be rejected.
- Project overview pages are shorter; people look for history under Activity.
- Live phone layout of the chat with a populated thread is verified by screenshots, not by `mobile.spec.ts` (the spec
  has no AI-generated messages to render). The spec covers the project pages with an empty chat.
- Visual choices are taste decisions made with the owner; they can be tuned in the tokens and the `.atlas-btn*` block.
