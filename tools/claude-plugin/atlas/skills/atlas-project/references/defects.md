# Known defects — UI/UX, chat, accessibility

**Observed on 2026-12-11** on a local build of `dev` (Next dev server + API with fixture AI + PostgreSQL), Playwright + axe-core, 26 pages × dark/light, mobile 390×844 on all 26 pages, keyboard walk on 4 pages, a scripted chat test. These IDs belong to this plugin; they do not match the numbering in the chat message where the audit was first reported.

**Before listing any item as open, re-verify it** (grep the cited file or re-run the check). Items fixed later must move to the "Fixed" table with the PR number. Items fixed in PR #133 are merged to `main` (via #134); the rows below keep the original wording so the history stays readable.

## Chat (requirements workspace — `apps/web/src/components/requirements/requirements-workspace.tsx`)

| ID   | Defect                                                                                                                                                                                                                            | Evidence                                |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| D-01 | Plain Enter adds a newline; sending needs Ctrl/Cmd+Enter. Check the visible hint                                                                                                                                                  | test: Enter → 0 POSTs; Ctrl+Enter sends |
| D-02 | Arabic (RTL) text: bubble `direction: ltr`, no `dir` attribute, mixed-language sentence order scrambled, while the model is told to answer in the user's language (`apps/api/src/requirements/prompt.ts`)                         | screenshot + computed style             |
| D-03 | Input silently truncated at 8000 characters (`maxLength`), no counter or warning; textarea fixed ≈62 px (`min-h-16 resize-none`)                                                                                                  | 9000 chars pasted → 8000 sent           |
| D-04 | When the AI fails (HTTP 502 `ai_unavailable`, `retryable: true`) the draft is kept but there is no Retry action; re-sending creates a **duplicate user message** (saved before the AI call) and duplicates persist after reload   | `resend.py`: 2 POSTs 502, bubbles 1→2   |
| D-05 | Unsent draft lost on page reload                                                                                                                                                                                                  | test                                    |
| D-06 | Thread (`max-h-[32rem] overflow-y-auto`) has no `role="log"`/`aria-live`, is not keyboard-focusable (axe `scrollable-region-focusable` on mobile); form has no accessible name; focus returns to `body` after a reply or an error | axe + focus probe                       |
| D-07 | Open questions show raw keys (`cloud.regions`); assistant meta shows internal text "fixture · fixture-1 · rev 1 · 8 updated"                                                                                                      | screenshot                              |
| D-08 | Mobile: composer ≈ y 1506 px (far below), textarea font 14 px (iOS zooms below 16 px), send button 31.6×36 px (<44 px target); no per-message actions (copy, retry, edit)                                                         | measured at 390 px                      |

## Stale or misleading product copy

| ID   | Defect                                                                                                                                                           | Where                                                 |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| D-09 | Lifecycle says Terraform is "Planned for M6 … Not available yet." although the Terraform tab and generator exist; stages GENERATION/REVIEW are `available:false` | `apps/web/src/lib/lifecycle.ts` (≈ lines 49, 56, 104) |
| D-10 | Stepper renders internal `M{n}` milestone tags to end users                                                                                                      | `components/workspace/lifecycle-stepper.tsx`          |
| D-11 | Designer toast still mentions M6                                                                                                                                 | `components/designer/designer.tsx` (≈ line 799)       |
| D-12 | "Generate Terraform" stays enabled on a version the generator will refuse (only `disabled={busy}`); user learns by clicking                                      | `components/architecture/terraform-panel.tsx`         |
| D-13 | Terraform tab GETs on refused versions return 409/422, logged as console errors (noise)                                                                          | console log                                           |
| D-14 | Duplicate `<title>` across project sub-pages                                                                                                                     | page scan                                             |

## Accessibility and polish (axe 4.x, WCAG 2.2 AA)

| ID   | Defect                                                                                                                                         | Evidence                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| D-15 | Logo link `aria-label="Atlas home"` does not contain the visible text (`label-content-name-mismatch`)                                          | 24 pages                   |
| D-16 | Links inside body text rely on color only: contrast 2.02:1 (`link-in-text-block`)                                                              | workspace overview         |
| D-17 | `heading-order` violation                                                                                                                      | architecture page          |
| D-18 | Duplicate unnamed `<aside>` landmarks (`landmark-unique`)                                                                                      | 3 pages                    |
| D-19 | No skip link: 15 tab stops before the chat textarea                                                                                            | keyboard walk              |
| D-20 | Designer canvas is only ≈614 px of 1440 px wide → effective node text ≈6 px, truncated labels (the diagram **is** centered; the issue is size) | `designer_fit` measurement |
| D-21 | No CSP and no HSTS header (other security headers present)                                                                                     | `next.config.ts`           |
| D-22 | axe "incomplete" (not reviewed): 512 color-contrast items on landing/designer, 24 `aria-prohibited-attr` on designer                           | axe                        |

## Verified good (keep it that way)

Zero axe `color-contrast` violations in both themes on 26 pages; (the 2026-12-11 claim of "no horizontal overflow at 390 px on all 26 pages" was wrong for the knowledge page, see D-25;) every page has one `h1` and one `main`; focus indicators visible on the 4 walked pages; 48 internal links return 200 (2 external not checked); AA contrast is enforced by 97 token pairs in unit tests; designer palette items are buttons with `aria-label="Add …"` plus click-to-add.

## Fixed

| ID                      | PR   | Date       | Note                                                                                                                                               |
| ----------------------- | ---- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-01 … D-12             | #133 | 2026-12-11 | Chat and copy fixes (Enter hint, `dir="auto"`, counter, retry without duplicates, draft in sessionStorage, ARIA, labels, …)                        |
| D-18, D-19              | #133 | 2026-12-11 | Named `<aside>` landmarks; skip link and `id="main-content"`                                                                                       |
| D-23 `/api/health` lies | #136 | 2026-12-12 | Found while measuring production memory: any configuration error was reported as "database unreachable". Now `reason: configuration` or `database` |

| D-25 knowledge page 765px wide on a 390px phone | #143 | 2026-12-12 | Reported by the owner with a phone screenshot. Cause: an `sr-only` table header escaped a non-`relative` `overflow-x-auto` wrapper. Fix: `relative` wrappers, responsive columns, `overflow-x: clip` net; guarded by `tests/e2e/mobile.spec.ts` |
| D-26 dots as status and decoration | #143 | 2026-12-12 | Owner asked for no dots: status now icon shapes, dashes in lists, line grids; `no-dots.test.ts` enforces it |
| D-27 reply appeared only after the whole model answer | #143 | 2026-12-12 | Chat streams over SSE with Stop; live-provider behaviour not yet verified (ADR-0022) |

| D-28 native browser dropdowns, plain tables, history column leaving a large empty area, flat buttons, bare search, heavy scrollbars, cramped chat | #145 | 2026-12-12 | Reported by the owner with 9 screenshots of the live app (ADR-0023). Also fixed on the way: `rounded-xl/2xl` produced no CSS because the theme had removed those radii; the chat widened the page on a phone (grid column without `minmax(0,1fr)`) |

Still open: D-13 … D-17, D-20 … D-22. New since 2026-12-11: **D-24** the SMTP transport is only unit-tested with a mocked `nodemailer`; no real mail has been sent.
