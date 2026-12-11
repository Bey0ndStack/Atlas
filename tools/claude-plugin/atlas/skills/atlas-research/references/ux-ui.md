# UI/UX and chat-bot UX for Atlas

**Evidence date: 2026-12-11** (audit of the local build: see `atlas-project/references/defects.md`, IDs D-xx). The recommendations are **judgment [J]** from that audit and general UX practice; none was user-tested. Order = suggested priority.

## A. Chat (requirements workspace) — fix first, it is the product's front door

1. **Make failure recoverable (D-04).** On `ai_unavailable` show "Your message was saved. Try again" with a **Retry** button that re-runs the AI step on the existing message instead of posting a new one (a duplicate user message today). Needs an API endpoint "re-run analysis for message X" (idempotent).
2. **Composer behaviour (D-01, D-03, D-08).** Enter sends, Shift+Enter newline (Ctrl/Cmd+Enter also sends); show the hint under the box; auto-grow up to ~8 lines; character counter near the 8000 limit with a clear message instead of silent truncation; font ≥ 16 px on mobile (prevents iOS zoom); send button ≥ 44×44 px; keep the composer sticky at the viewport bottom on mobile.
3. **RTL/Arabic (D-02).** Set `dir="auto"` on the textarea and on each bubble body so Arabic, English and mixed text order correctly; align bubbles to the reading direction; test with mixed Arabic + `terraform`/ARNs/`code`. The prompt already answers in the user's language.
4. **Accessibility of the thread (D-06).** `role="log"` with `aria-live="polite"` on the thread, `aria-busy` while analysing, a labelled form (`aria-label="Message the architecture analyst"`), move focus to the composer after a reply/error, make the scroll region focusable (`tabIndex=0`).
5. **Persist the draft (D-05)** in `sessionStorage` per project (try/catch; it can throw), clear on successful send.
6. **Show what the AI changed.** The IR panel already has provenance badges; add "8 updated" as a clickable diff ("these 8 fields changed in rev 3") with per-field undo. Humanize keys (D-07): `cloud.regions` → "Regions"; show the user's own words as the source quote.
7. **Open questions as the main interaction.** Render ≤3 questions as cards with suggested answers (chips) + "I don't know" (maps to `unknown`, which Atlas already handles explicitly) + "why are you asking?" (the rule or missing-field that triggered it).
8. **Per-message actions:** copy, retry, edit-and-resend (creates a new revision, does not rewrite history), pin as decision.
9. **Streaming (AI-10, not built).** Stream the assistant text; show stage labels ("extracting requirements", "checking gaps") rather than a spinner. Perceived latency matters more than total latency (analysis took ~1 s in fixture mode, real models took 12–59 s on large prompts in the evaluation).
10. **Internal text out of the UI (D-07):** hide "fixture · fixture-1 · rev 1" behind a "details" disclosure (keep provider/model for audit).
11. **Empty and first-run states:** example prompts ("Web app + Postgres for 5k users in eu-west-1"), "Skip chat and design visually" path, and a visible "AI is off — manual mode" state (the product already works without AI).

## B. Truthful lifecycle and navigation (D-09 … D-14)

- Update `lifecycle.ts` copy now that Terraform generation exists; show real states: **Generate** (enabled only when `generatable`), **Blocked by N findings** (with links), **Generated vN** (download, view), **Validated** (only when a runner exists).
- Remove `M{n}` tags and the "M6" toast from user-facing text; use plain names.
- Disable "Generate Terraform" with the blocker list when the version will be refused (`terraform-blockers.ts` already computes them).
- Avoid expected 409/422 console errors by returning a 200 with a `refused` payload for the read endpoint (or catching it client-side).
- Unique, descriptive `<title>` per page: "Findings · Storefront platform · Atlas".

## C. Designer (D-20)

The canvas is ≈43% of the viewport at 1440 px, so nodes render at ≈6 px text. Make side panels collapsible (default: inspector open, palette collapsed), add "fit to screen" and zoom-to-selection buttons, a minimap, and hide long labels until zoom ≥ 60%. Keep click-to-add (already keyboard-friendly).

## D. Accessibility checklist (WCAG 2.2 AA) (D-15 … D-19, D-22)

Add a skip link ("Skip to main content"); fix the logo `aria-label` to include the visible text; underline in-text links or raise their contrast to ≥ 3:1 against the surrounding text _and_ 4.5:1 against the background; fix heading order on the architecture page; give each `<aside>` a unique `aria-label`; review the 512 + 24 axe "incomplete" items manually (color-contrast on gradients/images, ARIA on React Flow nodes).

## E. Visual and interaction polish **[J]**

- Keep the Contour identity (graphite + single lime accent). Use the accent only for the primary action and focus; use neutral for everything else.
- One empty-state pattern across pages (icon, one sentence, one primary action).
- Loading: skeletons that reserve space (already done for the designer) on every route; optimistic UI for approvals with rollback on error.
- Microcopy in plain English; remove jargon (IR, provenance) from labels, keep it in tooltips.
- Mobile: the app is "view and decide" on phones; hide drag-and-drop affordances; make findings and approvals thumb-friendly.

## F. How to measure UX (none of this exists yet)

Instrument: time to first approved architecture, number of AI re-asks, % of questions answered "I don't know", retry rate after `ai_unavailable`, abandonment per lifecycle stage. Run 5 moderated sessions with the first-target-customer profile before building more features.

## Sources

Internal audit (this repo, 2026-12-11). General guidance consulted from knowledge, not re-fetched: WCAG 2.2 success criteria 1.4.3, 1.4.11, 2.4.1, 2.5.8, 4.1.3; WAI-ARIA `role="log"`. Add dated links here when this file is next refreshed.
