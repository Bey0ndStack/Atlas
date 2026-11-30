# ADR-0014: Visual designer on the shared architecture edit engine

**Status:** Accepted · 2026-11-30 · Implements M4 ([ROADMAP](../ROADMAP.md)), builds on ADR-0006 and ADR-0012

## Context

The designer must let users draw and edit AWS architectures while the Architecture IR stays the single source of
truth. Canvas edits must be validated exactly like API edits, history must never be rewritten, and diagrams
imported from draw.io must not smuggle in invented resources, properties or connections.

## Decision

- **One edit engine.** Canvas, inspector and API all express changes as typed `ArchitectureEdit` operations
  (`@atlas/domain` `applyArchitectureEdits`). The browser applies them locally to show the result and the live
  findings (`validateArchitecture`); on save the API re-applies the same operations, re-validates, checks
  membership and role, and stores a **new immutable version**. React components contain no architecture rules:
  allowed connections come from `allowedRelationshipTypes`, placement from the catalog.
- **Local draft vs committed history.** Undo/redo moves through the unsaved edit batches of the open version
  (consecutive moves are compacted). Committed history is changed only by new versions: _restore_ copies an
  earlier version into a new one; _combine_ builds a new version from whole layers of two versions and is refused
  with reasons when the result would be structurally invalid.
- **Layout in the IR.** Positions are stored as absolute canvas coordinates in `resource.layout` (layout never
  affects validation or generation). Containers (VPC, subnet) are sized to fit their children; Availability Zones
  are a visual grouping derived from `subnet.availability_zone`, not IR objects. IRs without layout get a
  deterministic automatic layout.
- **draw.io import.** Recognized AWS shapes become resources with `inferred` provenance from the document;
  required properties stay `unknown` unless the diagram states them (CIDR, AZ, region labels). A connector becomes
  a relationship only when its label names an allowed type or the catalog allows exactly one specific type.
  Unrecognized shapes, dropped connectors and mapping caveats are kept as review notes. A new validator rule,
  **ARCH-010**, blocks approval until every imported item is approved or resolved.
- **Approval staleness.** Approving a version never changes other versions; the overview reports an approval as
  stale when requirements changed after it or a newer unapproved version exists.
- **Export** renders the live canvas DOM to PNG/SVG in the browser (`html-to-image`); nothing is uploaded.

## Consequences

- No database migration was needed: imports, restores and combinations are rows in `architecture_versions` with
  `source` = `import` | `restore` | `combined`, and the import report lives in the version summary.
- The API JSON body limit is 2 MB (route-level Zod limits still apply; draw.io XML ≤ 1.5 MB).
- `@xyflow/react` v13 is a new dependency of the web app; `fast-xml-parser` of the domain package.
- Multi-user real-time co-editing is out of scope: concurrent saves are serialized by the unique
  `(project, version)` constraint and the loser gets a 409 asking to reload.
