# Contributing

## Workflow

1. Pick an issue from the current milestone (GitHub milestones mirror [ROADMAP.md](ROADMAP.md)).
2. Branch from `main`: `feat/<issue>-short-name`, `fix/…`, `chore/…`, `docs/…`.
3. Keep PRs small and focused; link the issue (`Closes #123`).
4. `npm run check` and `npm run test:integration` must pass locally; CI must be green.
5. Update docs and `docs/IMPLEMENTATION_STATUS.md` in the same PR when behavior changes.
6. Significant technical decisions get an ADR in `docs/adr/` (copy the format of an existing one).

## Commits

[Conventional Commits](https://www.conventionalcommits.org): `feat(projects): archive and restore`,
`fix(auth): …`, `docs: …`, `chore(ci): …`, `test: …`, `refactor: …`. Breaking changes use `!`.

## Code standards

TypeScript strict, no `any` without a comment explaining why. Validate inputs with Zod at service
boundaries. Web server-only code in `apps/web/src/server`, new backend domains in `apps/api`; pure logic in `packages/domain`. Tests for every service rule and
every validator rule (positive and negative). No secrets in code, fixtures or logs.

## Honesty rule

Never ship UI that looks functional but isn't. Label demo data. Describe planned features as planned.
