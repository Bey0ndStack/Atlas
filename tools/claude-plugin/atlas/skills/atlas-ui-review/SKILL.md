---
name: atlas-ui-review
description: This skill should be used before shipping or after changing any Atlas UI — "review the UI", "check the design", "take screenshots of Atlas", "does it fit a phone", "is the dropdown / table / chat OK", "why does the page overflow", "verify the new design", or when the owner sends screenshots of the live app and asks to fix the look.
---

# Atlas UI review and ship procedure

Use after every visual change. The owner reviews the live app from screenshots (often on a phone), so a change is not
done until it has been _looked at_ at 390px and 1440px, dark and light. Reply in Egyptian Arabic; code and file names stay English.

## 1. Turn the owner's screenshots into a checklist

For each screenshot write one line: page, what looks wrong, which rule or component it maps to (`atlas-design`
`references/components.md`). Typical mappings: native dropdown → `Select`; plain table → `Table`/`ProjectList`;
long history column → Activity tab; flat button → `.atlas-btn*`; bare search → command-style search bar; heavy
scrollbar → themed scrollbar in `globals.css`. State your interpretation of vague requests in the final report.

## 2. Build, test, then look

1. `npm run lint && npx tsc --noEmit -p apps/web && npx vitest run --project unit` in `apps/web` (tokens, no-dots, icons,
   select-nav). `npx prettier --write` the changed files; CI runs `prettier --check .`.
2. Start PostgreSQL 16 (+ pgvector), then the API and web servers with the E2E environment (see `docs/DEVELOPMENT.md`;
   export `ATLAS_KNOWLEDGE_WORKER=on`, `ATLAS_AI_FIXTURES=apps/web/tests/e2e/fixtures/analyst.json`). Seed a project with
   a populated chat by driving the real UI once (create project, send the two fixture prompts from `requirements.spec.ts`).
3. Run `node <plugin>/skills/atlas-ui-review/scripts/ui-shots.mjs` from `apps/web` (see the header of the script for
   the environment variables). It writes PNGs for each page at 1440px and 390px, dark and light, and prints horizontal
   overflow numbers. **Open the images** and compare them to the checklist from step 1.
4. Playwright: `source <e2e env> && npx playwright test` (stop manually started servers first; the config starts its own
   on ports 3000/4000). The first request to a freshly compiled dev route can be slow; the spec gives the project
   creation step 45s.

## 3. What to look for

- Anything wider than the viewport (the script prints `overflow` > 0), clipped menus, labels truncated to "…".
- Columns that do not line up between rows (use fixed widths for chips and action columns).
- Large empty areas beside a long column; text smaller than 12px; touch targets under 24px.
- Every colour from tokens, every status with a shape and a word, at most one primary button per view.
- Light theme: contrast of chips and muted text; the focus ring is visible.

## 4. Ship

Branch → commit → PR (`gh api repos/Bey0ndStack/Atlas/pulls -f title=… -f head=… -f base=main -F body=@file`) → wait for
**all** CI jobs (`gh api repos/Bey0ndStack/Atlas/commits/<sha>/check-runs`) → merge only with the owner's standing
permission (this repo: PRs with green CI may be merged by Claude) → wait for the Deploy "Roll out" → check
`/api/health` and a page in the browser. Never push to `main` directly. Do not send chat messages or submit forms in
the owner's live project without asking.

## Known limits

- `mobile.spec.ts` covers the shell, knowledge tabs and project pages with an empty chat; a populated chat on a
  phone is only verified by screenshot.
- Colours and shapes are taste decisions; offer alternatives, do not claim they are objectively better.
