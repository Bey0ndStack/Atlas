---
name: atlas-refresh
description: This skill should be used when the user says "update the Atlas plugin", "refresh Atlas state", "sync the plugin with the repo", "update Atlas status", "what changed in Atlas since last time", after any Atlas PR is merged or working session ends, or before status is quoted to anyone. It re-derives the facts in the atlas plugin from the repository, GitHub, CI and the web, rewrites the references, and re-packages the plugin.
---

# Atlas refresh protocol

The plugin is a snapshot. This protocol is what keeps it current. Run it in the order below, record **how** each fact
was verified, and never write a fact you did not just look at. Reply to the user in Egyptian Arabic; keep the report short.

## 0. Get access

- Repo: use `/home/claude/atlas` if present, otherwise attach `Bey0ndStack/Atlas` with the repo tool (`add_repo`) and clone.
- GitHub: `gh api repos/Bey0ndStack/Atlas/...` works (REST). GraphQL (`gh pr list`) is blocked — do not use it.
- The plugin source of truth is the repo folder `tools/claude-plugin/atlas` (on `dev`/`main` once merged). Edit it on a
  branch and open a PR (run `npx prettier --write tools/claude-plugin` first — CI runs `format:check`). If the repo is not
  available, rebuild from the `.plugin` the user attached and edit that copy.
- Never put keys or tokens in files. If a live AI call is needed (evaluations), read the key from an environment
  variable the user provided in this session, delete any temp file after use, and remind the user to rotate pasted keys.

## 1. Re-derive the facts (run in parallel where independent)

| Fact                             | Command / source                                                                                                                                                                                                                                           | Updates                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `main` HEAD and recent merges    | `gh api repos/Bey0ndStack/Atlas/commits/main --jq .sha`; `gh api "repos/Bey0ndStack/Atlas/pulls?state=all&per_page=15&sort=updated&direction=desc" --jq '.[]\|"\(.number)\t\(.state)\t\(.merged_at)\t\(.head.ref)\t\(.title)"'`                            | `status.md` Repository table               |
| CI on `main`                     | `gh api "repos/Bey0ndStack/Atlas/actions/runs?branch=main&per_page=3" --jq '.workflow_runs[]\|"\(.head_sha[0:7]) \(.status) \(.conclusion)"'` (expect all jobs; open the run's jobs if a run failed)                                                       | `status.md`                                |
| Open PRs, branches, issue counts | `pulls?state=open`, `branches`, `gh api "search/issues?q=repo:Bey0ndStack/Atlas+type:issue+state:open" --jq .total_count` (and `closed`)                                                                                                                   | `status.md`                                |
| Acceptance totals                | `grep -n "Totals at this revision" docs/V1_ACCEPTANCE.md` on the latest `main` (or `dev`)                                                                                                                                                                  | `status.md`                                |
| Test counts                      | Run only if PostgreSQL 16 + pgvector is available: `npm ci && npm run test && npm run test:integration`; otherwise copy the numbers from `docs/HANDOFF_*.md` / CI logs and mark "not re-run"                                                               | `status.md`                                |
| Design and determinism guards    | `npx vitest run src/styles src/components/brand src/lib/select-nav.test.ts` in `apps/web` (tokens, no-dots, icons, select navigation) and `npx vitest run src/terraform/determinism.test.ts` in `packages/domain`; if either fails on `main`, say so first | `atlas-design`, `atlas-deterministic-path` |
| Stale docs                       | `grep -n "Last updated" docs/IMPLEMENTATION_STATUS.md`; read `docs/TERRAFORM_GENERATION.md` §6                                                                                                                                                             | `status.md` Stale documents                |
| Defects                          | For each open `D-xx` in `defects.md`: grep the cited file/line or re-run the check; move fixed ones to **Fixed** with the PR number; run `git log --since=<last verified> -- <cited paths>` to see what changed                                            | `defects.md`                               |
| AI compatibility and quality     | Only when `apps/api/src/ai/**`, the generator, or a model changed: re-run the live smoke test and the evaluation (`ai-evals.md` method); otherwise keep and state the date                                                                                 | `ai-evals.md`                              |
| Deployment blockers              | `docs/DEPLOYMENT.md`, backlog issues #34, #35, #92–#96 states                                                                                                                                                                                              | `deploy-and-owner-inputs.md`               |
| Research                         | If an entry in `competitors.md`, `ai-architecture.md`, `performance.md` is older than 30 days: `WebSearch` then `WebFetch` the pages the search returns; record `retrieved on` + URL                                                                       | `atlas-research/references/*`              |
| Vercel/hosting terms             | Re-fetch https://vercel.com/terms (via a search result) when the user is about to deploy                                                                                                                                                                   | `deploy-and-owner-inputs.md`               |

If a source is unreachable (network, blocked host), keep the old value, write "not re-verified on <date>: <reason>", and say so in the report.

## 2. Rewrite the references

1. Edit only what changed. Update the **verified on** line of every file you touched; do not bump stamps on facts you did not re-check.
2. Keep honesty rules in `atlas-project/SKILL.md` intact (no "validated" claims, no PASS without CI, pricing = hypothesis).
3. Append one line to `atlas-project/references/changelog.md`: `date — what changed — how verified`.
4. Bump the patch version in `.claude-plugin/plugin.json` (0.3.0 → 0.3.1) for content changes; minor for new skills/files.

## 3. Mirror to the claude.ai Project (always-current copy)

If the Projects tool is available: `project_read` then `project_write` the full file **`atlas/STATE.md`** (one page: verified-on
date, `main` HEAD + CI, open PRs, acceptance totals, test counts, top 5 open defects, last evaluation summary, next
recommended steps, open owner decisions, link to the plugin version). Do **not** overwrite the user's own docs
(`atlas/V1_ACCEPTANCE.md`, `atlas/IMPLEMENTATION_STATUS.md`); if they are stale, say so and offer to refresh them.

## 4. Safety scan, validate, package

```bash
cd <plugin-dir>
grep -rEn "sk-an[t]-|gh[pousr]_[A-Za-z0-9]{20}|github_pa[t]_|AKI[A]-?[0-9A-Z]{12}|BEGIN [A-Z ]*PRIVATE KE[Y]|xo[x][bp]-" . || echo "clean"
python3 -c "import json;d=json.load(open('.claude-plugin/plugin.json'));assert d['name']=='atlas';print(d['version'])"
for s in skills/*/; do test -f "$s/SKILL.md" || echo "missing SKILL.md in $s"; done
zip -r /tmp/atlas.plugin . -x "*.DS_Store" -x "setup/*"
```

The scan must print "clean" (a match means stop and remove the secret, then tell the user). Then send `/tmp/atlas.plugin`
with `SendUserFile` (status "normal", one-line caption: version + what changed). Do not move it into any other folder.

## 5. Report (Arabic, ≤ 8 lines)

What changed since the last stamp; what could not be verified and why; defects fixed/new; the one decision or input that is
blocking the owner right now. Ask at most one question.

## Cadence and limits

- Run after every merged PR, at the end of every Atlas session, weekly for the research section, and before quoting status externally.
- A scheduled task can keep `atlas/STATE.md` fresh while nobody is chatting, but it starts a **fresh cloud session**, cannot edit a plugin the user already installed, and may lack GitHub or network access. Offer it only if the user wants it; the installed plugin is updated by installing a re-packaged `.plugin` produced by this protocol.
- The plugin never "watches" anything by itself. If the user asks for continuous updates, explain this limit honestly.
