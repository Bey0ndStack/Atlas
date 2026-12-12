---
name: atlas-deterministic-path
description: This skill should be used when working on Atlas's deterministic path — "strengthen the deterministic path", "Terraform generator", "golden tree", "add a template module", "add or change a rule", "rule registry", "why is the generator output different", "is the generated Terraform validated", or before changing anything in packages/domain (rules, terraform, ir).
---

# Atlas deterministic path

"Deterministic path" = everything that turns an approved Architecture IR into findings and Terraform **without a model,
a clock, randomness or the network**: `packages/domain/src/{rules,terraform,ir,architecture,requirements}`. Decisions:
ADR-0007 (templates, never the LLM), ADR-0015 (rule registry). Docs: `docs/TERRAFORM_GENERATION.md` (section
"Determinism guarantees"). Reply to the owner in Egyptian Arabic.

## What is pinned by tests (`packages/domain/src/terraform/determinism.test.ts`)

| Guarantee                            | How it is tested                                                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Output matches a reviewed tree       | golden files in `terraform/golden/full-stack/` (network, edge, compute, data) plus `golden/network-example/`; a stale golden file fails             |
| Same IR, same bytes, any input order | 25 seeded shuffles of resources, relationships and property keys, for network-only and full stack                                                   |
| Findings do not depend on order      | seeded shuffles of an architecture that breaks several rules                                                                                        |
| Files are clean                      | LF, final newline, no tabs/trailing spaces, no timestamps or machine paths, no `undefined`/`NaN`, no credential-shaped strings, sorted unique paths |
| Core stays pure                      | source scan for `Date.now`, `new Date()`, `Math.random`, `randomUUID`, `fetch`, `process.env`, timers, `node:fs`/network modules                    |
| Registry is well formed              | unique ids, name/description/remediation/evidence, version ≥ 1, a reference; structural and provenance rules cannot be disabled                     |

Fixture: `fullStackExample()` in `terraform/fixtures.ts` (the example architecture with security groups wired,
plain-HTTP listener, no `connects_to`).

## Rules of engagement

1. **Golden ≠ validated.** A golden tree proves stability, not correctness. Never say generated Terraform is
   validated, production-ready or passes `terraform validate`; no runner or binary exists yet (ADR-0008, planned).
2. **Refuse instead of default.** If a value is unknown or a relationship has no mapping, return a blocker; never guess.
3. **Change the generator → change the golden tree in the same PR**: from `packages/domain` run
   `UPDATE_GOLDEN=1 npx vitest run src/terraform/determinism.test.ts`, then read the diff like code. Bump
   `GENERATOR_VERSION` when output meaning changes.
4. **Adding a template module or rule**: extend the fixture so the new code is exercised, add positive and negative
   tests, regenerate the golden tree. A rule whose meaning changes gets its `version` bumped (overrides go stale on purpose).
5. **A purity test fails?** Move the clock, id or environment read out of the deterministic code and pass the value in as an
   argument; do not add an allow-list entry.
6. **A shuffle test fails?** Something depends on iteration order: sort by a stable key (id), never by insertion order
   or object key order.

## Commands

```bash
cd packages/domain && npx vitest run            # 200 tests at last count (2026-12-12)
npm run test -w @atlas/domain                   # from the repo root
```

## Known gaps (state them, do not hide them)

- No `terraform fmt/validate/plan`, TFLint or Checkov run on generated trees (CI validates only `infra/`, which is
  hand-written). Offline static checks of arguments and references were done once (`atlas-project` → `ai-evals.md`).
- Unsupported on purpose: `connects_to` (refused), EKS, autoscaling groups, HTTPS listeners/certificates, unresolved properties.
- The golden tree covers one full-stack shape; other shapes rely on per-module tests.
