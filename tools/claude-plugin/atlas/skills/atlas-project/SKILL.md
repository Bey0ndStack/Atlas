---
name: atlas-project
description: This skill should be used when the user asks about Atlas by BeyondStack — "where is Atlas now", "Atlas status", "what is blocked", "what's left for V1", "known bugs/defects in Atlas", "why did we decide…", "how does Atlas generate Terraform", "what did the Claude/Anthropic evaluation show", "what do we need to deploy Atlas / put it on Vercel", or when planning any Atlas work and current project facts are needed.
---

# Atlas project knowledge

Atlas is an AI architecture-to-Terraform SaaS (AWS + Terraform only). Repo: `Bey0ndStack/Atlas` (private).
The user writes to Claude in **Egyptian Arabic**; reply in Arabic unless asked otherwise, keep code, file names and
identifiers in English, and ask at most one question per reply.

## Workflow

1. Identify what the user needs: status, architecture, a decision, a defect, an evaluation result, or deployment.
2. Read only the matching reference file(s) from `references/` (table below). Do not load them all.
3. Check the **verified on** date on every fact you intend to state. If it is older than 7 days, or the user is about
   to act on it (merge, deploy, quote to a customer), re-verify first: run the commands listed in
   `atlas-refresh` for that fact, or say plainly that the fact is a snapshot from `<date>`.
4. If you learn something new that changes a reference (a PR merged, a bug fixed, a test count changed), update the
   reference and append to `references/changelog.md`, or tell the user a refresh is due.
5. Answer from the reference, not from memory. Cite repo paths (`docs/…`, `apps/…`) so the user can check.

## Reference map

| Question                                                                                     | Read                                    |
| -------------------------------------------------------------------------------------------- | --------------------------------------- |
| Where are we, what is done / partial / blocked, PRs, CI, test counts                         | `references/status.md`                  |
| Monorepo layout, data flow, AI design, Terraform generator rules, security model             | `references/architecture.md`            |
| Decisions (ADRs, pricing, refusal policy) and the reasons                                    | `references/decisions.md`               |
| Known UI/UX/chat defects and accessibility findings                                          | `references/defects.md`                 |
| Anthropic model compatibility, Terraform quality evaluation of Claude vs the Atlas generator | `references/ai-evals.md`                |
| Deploying (Vercel, API host, Postgres), what the owner must provide                          | `references/deploy-and-owner-inputs.md` |
| What changed and when                                                                        | `references/changelog.md`               |

For market, UX, AI-architecture or performance ideas, use the `atlas-research` skill. For how things should look (palette,
icons, no dots, dropdowns, buttons, tables, phone layout, chat reply) use `atlas-design`, and `atlas-ui-review` to check or ship a UI change; for the generator, the rules and their tests use
`atlas-deterministic-path`.

## Non-negotiable honesty rules

- Never say generated Terraform is "validated", "production-ready" or "passes terraform validate". No `terraform`,
  `tflint` or isolated runner exists yet; only offline static checks were run (see `ai-evals.md`).
- Never mark an acceptance criterion PASS (in `docs/V1_ACCEPTANCE.md` or anywhere else) unless its tests pass in CI.
- Pricing is a hypothesis built on assumed token counts; say so, and do not give financial advice.
- Work happens on branches and PRs. Do not merge to `main` unless the user agrees in that conversation.
- Never write an API key, token or password into this plugin, the repo, docs, commits or chat output. If the user pastes
  one, use it only through an environment variable, delete any temporary file after use, and tell the user to rotate it.
- Do not claim a file, PR or check state you have not looked at in this session; say "last verified on <date>".
