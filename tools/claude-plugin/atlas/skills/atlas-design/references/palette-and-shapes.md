# Palette and status shapes (snapshot)

**Verified on 2026-12-12** against `apps/web/src/styles/tokens.css` on `main` `f27cbb9` (PR #143, merged).
If the file changed since, the file wins.

| Role                       | Dark                              | Light                             |
| -------------------------- | --------------------------------- | --------------------------------- |
| page / sidebar             | `#14171b` / `#181b20`             | `#fafbfc` / `#f3f5f8`             |
| surface / elevated / hover | `#1c2025` / `#23282e` / `#2a3037` | `#eef1f5` / `#e7ebf0` / `#dfe4ea` |
| border / strong / control  | `#2a2f36` / `#3a414a` / `#6b7480` | `#dde2e8` / `#c4ccd5` / `#7a838f` |
| text / 2 / muted           | `#e6e9ed` / `#aeb5bf` / `#8f97a3` | `#171a1f` / `#464d57` / `#596170` |
| accent (brand, button)     | `#8fb4f0` (button text `#0d1829`) | `#2f5fb3` (button text `#ffffff`) |
| success / danger / warning | `#62c08f` / `#ec7479` / `#deaa4d` | `#1b7448` / `#b3303a` / `#855300` |

Status shapes: success `CircleCheck`, danger/critical `OctagonAlert`, warning/high `TriangleAlert`, idle/planned
`CircleDashed`, waiting `Clock`, in progress spinning `LoaderCircle`, severity medium `CircleAlert`, low
`CircleArrowDown`, info `Info`. Always paired with a word.

Atlas icon set (15): contour, requirements, alternatives, design, validation, terraform, review, knowledge, rules,
cost, region, export, security, analyst, spark.

Shape and effect tokens (same in both themes unless noted): radius `sm 6 / md 8 / lg 12 / xl 14 / 2xl 20` px;
button shadows and gradients are tokens (`--atlas-btn-top-light`, `--atlas-btn-sheen`, `--atlas-btn-shadow-primary`,
`…-primary-hover`, `…-secondary`, `…-secondary-hover`, `--atlas-btn-glow`, `--atlas-highlight`,
`--atlas-highlight-strong`, `--atlas-seg-shadow`), each with a dark and a light value.

Why cool slate and azure: long sessions in a developer tool; saturated lime on warm graphite (ADR-0018) was loud and
looked unlike the mature tools the owner pointed to. This is a comfort hypothesis, not a measurement.
