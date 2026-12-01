# Requirements IR (`atlas.requirements/v0`)

**Status:** implemented end to end (M2). Schema: [`packages/domain/src/ir/requirements-ir.ts`](../packages/domain/src/ir/requirements-ir.ts);
engine (apply AI updates, user decisions, clarification, progress): `packages/domain/src/requirements/`;
persistence and API: `apps/api/src/requirements/`; UI: `apps/web/src/components/requirements/`.

The Requirements IR captures **what the user wants**, with no implementation choices. The Architecture IR
captures **how** — they are deliberately separate ([ADR-0006](adr/0006-separate-requirements-and-architecture-ir.md)).

## Structure

Every field is a _tracked value_: `{ value?, provenance }` (see [ARCHITECTURE_IR.md §2](ARCHITECTURE_IR.md#2-provenance-and-decision-states)).

| Section           | Fields                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `workload`        | `summary`, `type` (web_application, api, data_pipeline, batch, static_site, event_driven, other)          |
| `cloud`           | `provider` (aws), `regions` (AWS region codes)                                                            |
| `traffic`         | `expectedUsers`, `peakRequestsPerSecond`, `pattern`                                                       |
| `availability`    | `target` (best_effort, high, mission_critical), `rtoMinutes`, `rpoMinutes`                                |
| `data`            | `stores` (relational, key_value, …), `classification` (public → regulated)                                |
| `security`        | `compliance` (free-form framework ids), `publicExposure`                                                  |
| `budget`          | `monthlyUsdMax`, `priority` (minimize_cost, balanced, maximize_resilience)                                |
| `preferences`     | `compute` (containers, serverless, virtual_machines, no_preference), `teamOpsMaturity`, `iac` (terraform) |
| `constraints[]`   | free-text constraints with provenance                                                                     |
| `openQuestions[]` | `field`, `question`, `priority`, `status`                                                                 |

Top level: `schemaVersion`, `projectId`, `revision` (monotonic; every accepted change is a new revision).

## Missing information

`findMissingRequirements(ir)` returns the critical requirements whose state is `unknown` or `rejected`, in
design-impact order: workload type, regions, expected users, availability target, data classification,
public exposure, budget priority, compute preference. Milestone 2 turns these into at most three
clarification questions per turn.

### Example

For _"An e-commerce app on AWS for ~50,000 users, highly available, reasonable costs, containers"_:
`workload.type`, `traffic.expectedUsers`, `availability.target`, `budget.priority`, `preferences.compute`
are `specified`; `data.stores = [relational]` is `inferred` (with rationale); `cloud.regions` and
`data.classification` are `unknown` → two clarification questions. (See `exampleRequirements()` and its tests.)
