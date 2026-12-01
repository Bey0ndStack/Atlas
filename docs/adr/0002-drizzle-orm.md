# ADR-0002: Drizzle ORM and committed SQL migrations

**Status:** Accepted · 2026-11-30

## Context

The brief allows Prisma or Drizzle; the sibling Makka project uses Prisma. While bootstrapping, Prisma's
CLI could not download its native engines (`binaries.prisma.sh` blocked by the build environment's egress
policy). Atlas will run tooling in restricted and, later, customer-hosted/air-gapped environments, where a
second binary CDN is a liability.

## Decision

Use Drizzle ORM (pure TypeScript) with node-postgres, `drizzle-kit generate` for SQL migrations committed
under `drizzle/`, and a small migrator script (`scripts/migrate.ts`). CI runs `drizzle-kit check` to catch
drift.

## Consequences

- No native engine download; works anywhere npm works. SQL migrations are reviewable.
- Typed queries close to SQL make tenant filters explicit and easy to audit.
  − Diverges from Makka's Prisma convention; contributors moving between repos must switch mental models.
  − Fewer high-level conveniences than Prisma (e.g. nested writes); we use explicit transactions.
