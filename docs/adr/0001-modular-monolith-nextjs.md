# ADR-0001: Modular monolith on Next.js + TypeScript

**Status:** Accepted · 2026-11-30 · Amended by [ADR-0012](0012-nextjs-nestjs-hybrid.md) (NestJS API for new domains)

## Context

Small team, MVP stage, many domains (identity, projects, AI, architecture, validation, generation). The
sibling BeyondStack product (Bey0ndStack/makka) already uses Next.js 15 + TypeScript, so the org has tooling
and know-how there.

## Decision

One Next.js App Router application in TypeScript (strict). Domains are folders with enforced boundaries
(`src/server/<domain>`, pure `src/domain`), not services. The only planned separate process is the
Terraform runner (ADR-0008), for isolation rather than scale.

## Consequences

- One deploy, one database, simple local dev and refactoring across domains.
- Server Components/Actions keep secrets and model calls server-side by default.
  − Boundaries depend on discipline and lint rules; extract a service only when a measured need appears.
