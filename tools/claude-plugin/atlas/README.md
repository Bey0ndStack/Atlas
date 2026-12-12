# Atlas plugin

Knowledge and update protocol for **Atlas by BeyondStack** (AI architecture → Terraform SaaS).

| Skill                      | Use it when you ask…                                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `atlas-project`            | "where is Atlas now?", "what is blocked?", "what are the known bugs?", "why did we decide X?", "what did the Claude evaluation show?", "what do we need to deploy?"  |
| `atlas-research`           | "who are the competitors?", "how do we improve the UI/UX / the chat / the AI architecture / frontend or backend performance?"                                        |
| `atlas-design`             | "what are the design rules?", "is this on-brand?", "why no dots?", "which dropdown / button / table do I use?", "phone layout", "how should the chat reply animate?" |
| `atlas-ui-review`          | "review the UI", "take screenshots", "does it fit a phone?", the owner sends screenshots and asks to fix the look                                                    |
| `atlas-deterministic-path` | "strengthen the generator / rules", "golden tree", "add a template module or a rule", "is the Terraform validated?"                                                  |
| `atlas-refresh`            | "update the plugin", "refresh Atlas state", "sync the plugin with the repo", or at the end of any working session                                                    |

## How "live" works (read this)

A plugin is a **snapshot**. It cannot watch GitHub by itself. It stays current because `atlas-refresh` tells Claude to
re-read the repository, GitHub (REST), CI and the project docs, rewrite the files in `skills/*/references/`, append a
line to `changelog.md`, and hand you a re-packaged `.plugin`. Every fact in the references carries a **verified on**
date and a **how** (local command, GitHub REST, web page, or "reported by owner"). Anything older than 7 days, or
with no date, must be re-checked before it is repeated as current.

Run the refresh at least: after every merged PR, after every working session, and before you quote status to anyone.

## What is deliberately not in here

- Secrets, API keys, tokens, customer data. Never add them.
- Copies of the repo docs. The references summarise and point at `docs/*.md`; the repo stays the source of truth.

## Layout

```
.claude-plugin/plugin.json
skills/atlas-project/        SKILL.md + references/{status,architecture,decisions,defects,ai-evals,deploy-and-owner-inputs,changelog}.md
skills/atlas-research/       SKILL.md + references/{competitors,ux-ui,ai-architecture,performance}.md
skills/atlas-design/         SKILL.md + references/{palette-and-shapes,components}.md
skills/atlas-ui-review/      SKILL.md + scripts/ui-shots.mjs (screenshots at 1440px and 390px, dark and light, overflow numbers)
skills/atlas-deterministic-path/  SKILL.md (invariants, tests, how to extend the generator and the rules)
skills/atlas-refresh/        SKILL.md (the update protocol)
```
