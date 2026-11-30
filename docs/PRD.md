# Product Requirements — Atlas MVP

Status markers: ✅ implemented · 🟡 partial · ⏳ planned. Kept in sync with
[`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

## 1. Goal

Deliver a usable MVP in which an engineer can go from a plain-language description of a system to an
approved AWS architecture and validated, downloadable Terraform for a limited, well-tested resource set.

## 2. Users and jobs

| User                    | Job to be done                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------- |
| DevOps / cloud engineer | Get a sound, reviewable AWS design and Terraform skeleton fast, without losing control |
| Consultant / MSP        | Produce explainable designs for clients and keep a decision trail                      |
| Platform team           | Encode standards (later: custom policies, private modules)                             |

## 3. MVP scope

| #   | Capability                                      | Status                                                |
| --- | ----------------------------------------------- | ----------------------------------------------------- |
| 1   | Authentication (register, login, verify, reset) | ✅                                                    |
| 2   | User dashboard                                  | ✅                                                    |
| 3   | Project management with history                 | ✅                                                    |
| 4   | Requirements-based AI chat                      | ⏳ M2                                                 |
| 5   | Requirements IR                                 | 🟡 schema + missing-info detection; no persistence/UI |
| 6   | Architecture IR                                 | 🟡 schema + catalog + validator; no persistence/UI    |
| 7   | Clarification workflow                          | ⏳ M2                                                 |
| 8   | Architecture alternatives                       | ⏳ M3                                                 |
| 9   | AWS architecture generation                     | ⏳ M3                                                 |
| 10  | Interactive visual canvas                       | ⏳ M4                                                 |
| 11  | Basic architecture rules                        | 🟡 structural rules ARCH-000…009 + SEC-001            |
| 12  | Missing-information detection                   | 🟡 library function for critical requirements         |
| 13  | User approval workflow                          | ⏳ M3 (provenance model in place)                     |
| 14  | Terraform generation (limited AWS set)          | ⏳ M6                                                 |
| 15  | terraform fmt / validate                        | ⏳ M6                                                 |
| 16  | Basic security checks                           | 🟡 SEC-001 public database                            |
| 17  | Terraform download                              | ⏳ M6                                                 |
| 18  | Project & architecture version history          | 🟡 project history ✅; architecture versions ⏳ M3    |

Out of scope for MVP: billing, enterprise SSO, Kubernetes, multi-cloud, automatic apply.

## 4. Journey

1. Register → 2. Create project → 3. Describe needs → 4. AI extracts requirements → 5. AI asks for missing
   information → 6. AI proposes alternatives → 7. Compare → 8. Select/modify → 9. Diagram → 10. Validate →
2. Review findings → 12. Approve decisions → 13. Generate Terraform → 14. Automated validation →
3. Review code → 16. Download → 17. (later) Pull request.

Steps 1–2 are implemented. The project page shows a progress indicator; stages not yet built are labeled
"planned" with their milestone and are not interactive. Users must be able to go back and revise earlier
decisions without losing history (new versions, never rewrites).

## 5. Functional requirements by module

- **A — SaaS foundation:** registration, verification, reset, OAuth-ready identity model, profiles, personal
  workspaces, multiple projects, history, organizations, RBAC foundation, usage tracking, subscription-ready
  plans, dashboard, multi-tenant isolation. _Implemented except OAuth providers, team orgs, production mail._
- **B — AI Architecture Engineer:** extract business and technical requirements; detect missing/ambiguous
  information; ask few, relevant questions; distinguish user facts from AI assumptions; recommend and compare
  alternatives (e.g. ECS Fargate vs EKS vs EC2) on the user's priorities — never Kubernetes by default.
- **C — Visual designer:** canvas synchronized with Architecture IR; connections are typed relationships.
- **D — Intelligence engine:** formal versioned IRs; dependency, placement, cycle, missing-config and
  unsupported-resource detection. _Structural part implemented._
- **E — Alternatives & decisions:** explainable scoring across cost, security, availability, reliability,
  scalability, operational complexity, maintainability, performance, flexibility; user-weighted.
- **F — Knowledge (RAG):** versioned official sources; retrieved text is data, never instructions; RAG never
  decides Terraform correctness alone.
- **G — Terraform generation:** deterministic, template-based, from approved IR only.
- **H — Security, cost, validation:** deterministic checks first (fmt, validate, TFLint, Checkov, rules);
  costs always with assumptions, region, pricing basis and exclusions. Never auto-apply.
- **I — Git:** export locally first; PRs later.
- **J — Monetization:** Community / Pro / Team / Enterprise as configuration. Prices are hypotheses
  (Pro $19–29/mo, Team $99–249/mo, Enterprise custom).

## 6. Non-functional requirements

Security and tenant isolation (see [SECURITY.md](SECURITY.md)); accessibility (WCAG 2.1 AA target);
dark/light themes; realistic loading/empty/error states; no placeholder controls that pretend to work;
demo data always labeled.

## 7. Key acceptance scenarios

1. User describes an AWS architecture. 2. Requirements extracted correctly. 3. Missing information
   detected. 4. User rejects a recommendation. 5. Design updates without losing previous decisions.
2. Diagram change updates Architecture IR. 7. Public database detected when policy disallows it ✅.
3. Generator does not invent unresolved properties (validator side ✅). 9. Invalid Terraform rejected.
4. Users cannot access other organizations' projects ✅. 11. Destructive plan actions identified.
5. Schema-violating LLM responses handled safely.
