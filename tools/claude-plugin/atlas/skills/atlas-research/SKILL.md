---
name: atlas-research
description: This skill should be used when the user asks to research or improve Atlas — "who are Atlas's competitors", "what do competitors do better", "how do we improve the UI/UX or the chat", "how should the AI architecture evolve", "frontend or backend performance of Atlas", "what should we build next", "update the research", or when a product decision needs market, UX, AI or performance evidence.
---

# Atlas research

A living, dated research section for Atlas by BeyondStack. Reply in Egyptian Arabic unless asked otherwise; keep product
and tool names in English.

## Workflow

1. Pick the topic and read only that reference:
   - Competitors, positioning, gaps → `references/competitors.md`
   - UI/UX, chat-bot UX, accessibility → `references/ux-ui.md`
   - AI architecture and model use → `references/ai-architecture.md`
   - Frontend and backend performance → `references/performance.md`
2. Separate **evidence** (a dated, linked source or a measurement from this repo) from **judgment** (your recommendation).
   Label each. Never present marketing claims (accuracy %, ROI %) as facts.
3. If an entry is older than 30 days, or the user is making a decision on it, re-research it first: `WebSearch` for the
   topic, then `WebFetch` the specific pages that the search returned (the fetch tool refuses URLs that no search or user
   message supplied). Prefer vendor docs, changelogs and release notes, and say when only a third-party page was found.
4. Update the reference file: add the new finding with `retrieved on <date>` and the URL, mark superseded lines instead of
   silently deleting them, and append a line to `../atlas-project/references/changelog.md`.
5. End every answer with the "Sources:" list as markdown links, and with one concrete next step tied to the Atlas backlog
   (issue numbers where they exist).

## Rules

- Do not invent competitor prices, features, customer counts or funding. If a page did not state it, write "not stated on <page>".
- Atlas scope is AWS + Terraform only; compare on that axis and say when a competitor covers more clouds.
- Atlas principles to evaluate every idea against: requirements before design; the AI proposes and the user decides;
  unknowns stay explicit; Terraform is deterministic and never LLM-written; never claim production-readiness without evidence.
- Pricing is a hypothesis (`../atlas-project/references/decisions.md`); do not give financial advice.
- When research suggests a change to the product, record it as a proposal in the reference, not as a decision. Decisions
  are the owner's and go to `atlas-project/references/decisions.md` after they agree.
