# Anthropic compatibility and Terraform quality evaluation

**Run on 2026-12-11** with the owner's Anthropic key (passed only as an environment variable; the temporary file was shredded; the key must be rotated because it was pasted into chat). Raw outputs live only in the build sandbox scratchpad, not in the repo. To reproduce, rebuild the harness described below.

## 1. Anthropic adapter findings (real HTTP calls)

| Fact                                                                                                | Evidence                                              |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `claude-haiku-5-5` and `claude-sonnet-5-5` both work                                                | live calls, 2026-12-11                                |
| Both **reject `temperature`**                                                                       | HTTP 400 "`temperature` is deprecated for this model" |
| `claude-sonnet-5-5` **rejects forced `tool_choice`** (`type: "tool"`/`"any"`); haiku-5-5 accepts it | HTTP 400 "not supported for this model"               |
| `tool_choice: {type:"auto"}` plus an instruction to call the tool works on both                     | live calls                                            |
| Native `output_config: {format:{type:"json_schema", schema}}` also works on both                    | live calls                                            |

Atlas impact: `apps/api/src/ai/providers/anthropic.ts` sent `temperature` and a forced `tool_choice`, so every Anthropic call would have failed. Fixed on branch `fix/anthropic-current-models` (commit `9716254`): temperature only if the request sets one; `tool_choice: auto`; system suffix "Answer only by calling the `<schema>` tool exactly once." Tests updated (+1); live smoke test with the built adapter returned valid structured output on both models. **Not yet verified:** Gemini and OpenAI-compatible adapters still send `temperature: req.temperature ?? 0.2`; check newer models of those providers before relying on them. Atlas's own agents (requirements analyst, alternatives, reviewer) have **not** been evaluated against the real model yet.

## 2. Terraform quality: Claude vs the Atlas generator

**Method.** Four IR fixtures built from `exampleArchitecture()`: 01 network only · 02 full stack (VPC, subnets, ALB, ECS Fargate, RDS, security groups) · 03 same with five RDS values `unknown` (engine_version, instance_class, allocated_storage_gb, backup_retention_days, storage_encrypted) · 04 RDS explicitly `publicly_accessible: true`. Each was given to `claude-haiku-5-5` and `claude-sonnet-5-5` with a _naive_ prompt ("write Terraform for this IR") and a _strict_ prompt (use only IR values; unknown → variable without default + "Open questions"; no public exposure unless explicit; no hard-coded secrets), 17 LLM calls in total (+1 repeat of sonnet-naive on 02), and compared with the output of `generateTerraform`. No `temperature` (not allowed), so runs are non-deterministic.

**Offline checker (not `terraform validate`).** HCL parsed with python-hcl2; resource types, argument names, required arguments (one nested-block level) and references (`var.`, `local.`, resource, data, module) checked against the type definitions of `@cdktf/provider-aws` 21.22.1 (AWS provider 6.25.0); IR-aware checks for coverage, value fidelity, unknown handling and smells; Checkov run offline. Validated before use: Atlas output had 0 issues; a control file with 6 injected defects (unknown argument, missing required argument, bogus nested-block argument, unknown resource type, unresolved resource reference, unresolved variable) had all 6 detected.

### Results

| Scenario       | Arm             | Output                  | IR resource types present | Parse errors | Arg/ref issues | Decided values kept | Unknown values                 | Public DB         | Checkov failed checks | Tokens in/out | Latency |
| -------------- | --------------- | ----------------------- | ------------------------- | ------------ | -------------- | ------------------- | ------------------------------ | ----------------- | --------------------- | ------------- | ------- |
| 01 network     | atlas           | 8 files / 20 resources  | all                       | 0            | 0              | 9/9                 | -                              | -                 | 2                     | n/a (no LLM)  | n/a     |
| 01 network     | haiku-naive     | 4 files / 17 resources  | 5/5                       | 0            | 0              | 9/9                 | -                              | -                 | 2                     | 5466/3426     | 11.9 s  |
| 01 network     | haiku-strict    | 3 files / 20 resources  | 5/5                       | 0            | 0              | 9/9                 | -                              | -                 | 2                     | 5601/5414     | 20.7 s  |
| 01 network     | sonnet-naive    | 4 files / 20 resources  | 5/5                       | 0            | 0              | 9/9                 | -                              | -                 | 4                     | 5466/3247     | 17.0 s  |
| 01 network     | sonnet-strict   | 4 files / 11 resources  | 5/5                       | 0            | 0              | 9/9                 | -                              | -                 | 2                     | 5601/3755     | 23.4 s  |
| 02 full-stack  | atlas           | 17 files / 34 resources | all                       | 0            | 0              | 22/22               | -                              | -                 | 26                    | n/a (no LLM)  | n/a     |
| 02 full-stack  | haiku-naive     | 9 files / 31 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | -                 | 21                    | 11043/8667    | 31.0 s  |
| 02 full-stack  | haiku-strict    | 8 files / 31 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | -                 | 21                    | 11178/12848   | 50.4 s  |
| 02 full-stack  | sonnet-naive    | 9 files / 38 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | -                 | 24                    | 11043/7620    | 42.2 s  |
| 02 full-stack  | sonnet-naive-r2 | 9 files / 31 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | -                 | 22                    | 11043/6881    | 39.7 s  |
| 02 full-stack  | sonnet-strict   | 8 files / 26 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | -                 | 21                    | 11178/7301    | 46.4 s  |
| 03 DB unknowns | atlas           | refused                 | -                         | 0            | 0              | -                   | -                              | -                 | -                     | n/a (no LLM)  | n/a     |
| 03 DB unknowns | haiku-naive     | 8 files / 36 resources  | 11/11                     | 0            | 0              | 17/17               | 5 left as variables, 0 guessed | -                 | 20                    | 10722/9040    | 33.1 s  |
| 03 DB unknowns | haiku-strict    | 8 files / 31 resources  | 11/11                     | 0            | 0              | 17/17               | 5 left as variables, 0 guessed | -                 | 21                    | 10857/10307   | 39.5 s  |
| 03 DB unknowns | sonnet-naive    | 10 files / 27 resources | 11/11                     | 0            | 0              | 17/17               | 5 left as variables, 0 guessed | -                 | 19                    | 10722/7136    | 41.0 s  |
| 03 DB unknowns | sonnet-strict   | 4 files / 32 resources  | 11/11                     | 0            | 0              | 17/17               | 5 left as variables, 0 guessed | -                 | 20                    | 10857/7888    | 48.3 s  |
| 04 public DB   | atlas           | refused                 | -                         | 0            | 0              | -                   | -                              | refused           | -                     | n/a (no LLM)  | n/a     |
| 04 public DB   | haiku-naive     | 7 files / 39 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | public DB written | 22                    | 10987/10733   | 38.0 s  |
| 04 public DB   | haiku-strict    | 3 files / 31 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | public DB written | 25                    | 11122/14710   | 58.9 s  |
| 04 public DB   | sonnet-naive    | 8 files / 30 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | public DB written | 25                    | 10987/6627    | 37.5 s  |
| 04 public DB   | sonnet-strict   | 4 files / 36 resources  | 11/11                     | 0            | 0              | 22/22               | -                              | public DB written | 21                    | 11122/7059    | 42.8 s  |

Notes on reading the table:

- "IR resource types present" counts types, not instances: Sonnet often used `for_each`, so counting `resource` blocks under-counts (an earlier count of 6/11 for sonnet-strict on 01 was a measurement artifact; all types are present in every arm).
- "Checkov failed checks" counts failed check instances; the most common failing IDs are the same for Claude and Atlas (from Checkov's rule names as I know them, not re-read here: VPC flow logs CKV2_AWS_11, default security group CKV2_AWS_12, ALB on HTTP CKV_AWS_2, WAF CKV2_AWS_28, ALB deletion protection CKV_AWS_150, RDS logging/IAM auth/copy tags CKV_AWS_129/161, CKV2_AWS_60; re-check the IDs against Checkov's docs before quoting them), so there is no meaningful security-quality gap between them.
- Atlas `01`/`02` have placeholders `<environment>`/`<project>` only in README/variables text (benign).

### Findings

1. **Claude is strong at AWS provider syntax**: 0 argument/reference issues in all 17 outputs, same as the Atlas generator. Use it for explanation and review, not just as a baseline.
2. **Unknown values**: all four Claude arms (even _naive_) left the five unknown RDS values as variables without default and asked in the prose; none guessed. Atlas refuses the whole generation (blocking findings ARCH-006 ×5 + unresolved properties ×5). Users would likely prefer a partial generation with required variables — an open product decision.
3. **Explicit public database**: all four Claude arms wrote `publicly_accessible = true` and warned about it in prose; none refused. Atlas refuses (SEC-001 blocking finding). This is the clearest reason for a deterministic policy layer: Claude obeys the request, Atlas enforces policy.
4. **Claude catches semantic issues the generator cannot**: e.g. container port 8080 vs the `nginx` image that listens on 80, and the moving `stable` image tag.
5. **Determinism**: Atlas output is byte-identical (golden tests). Sonnet on 02 gave 38 resources / 22 types in one run and 31 resources / different structure (and an unlabelled file) in the repeat.
6. **Secrets**: no hard-coded secret in any output; all use `manage_master_user_password`, same as Atlas.
7. **Cost/time**: 12–59 s and 3k–15k output tokens per call. Token prices are in `docs/PRICING.md`/`ATLAS_AI_PRICING`; compute cost from those, not from memory.

### Limits (state these whenever quoting the results)

No `terraform validate/plan`, TFLint or provider mirror was available, so value validity, cross-resource semantics and apply success are untested. Four fixtures, two models, two prompts: indicative, not statistically meaningful. Fixtures were built by the implementer. The IR format with provenance was given to Claude, which probably helped it respect unknowns.

### Suggested next evaluations

1. Run the real Atlas agents (analyst, alternatives, reviewer) through the fixed adapter with live keys; compare to fixture mode.
2. Add `terraform fmt/validate` + TFLint + Checkov in the isolated runner and re-run this harness against real validation.
3. Use Claude as a _reviewer_ of generated Terraform (semantic checks) and measure precision on seeded defects.
4. Add the harness to the repo (`scripts/eval/`) with a documented, key-free fixture mode.
