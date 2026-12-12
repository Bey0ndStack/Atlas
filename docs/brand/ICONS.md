# Atlas icons

Three families, each with one job. Decision: [ADR-0021](../adr/0021-contour-calm.md); earlier choice of AWS icons
and Lucide: [ADR-0017](../adr/0017-official-aws-icons-and-lucide.md).

| Family | Use for | Source |
| --- | --- | --- |
| **Atlas icons** | Atlas's own concepts: lifecycle stages, navigation, the analyst | `apps/web/src/components/brand/atlas-icons.tsx` |
| **Lucide** | Generic interface actions (search, close, chevrons, status shapes) | `lucide-react` |
| **AWS Architecture Icons** | AWS services on the canvas, palette and resource lists | `apps/web/public/icons/aws/`, `AwsIcon` |

## The Atlas set (15)

`contour`, `requirements`, `alternatives`, `design`, `validation`, `terraform`, `review`, `knowledge`, `rules`,
`cost`, `region`, `export`, `security`, `analyst`, `spark`. Exported as components (`ContourIcon`, `SparkIcon`, …),
as the map `ATLAS_ICONS`, and `STAGE_ICONS` (lifecycle stage → icon).

Construction rules (checked by `atlas-icons.test.ts`):

- 24 × 24 viewBox, stroke 1.75, round caps and joins, `fill="none"`, `currentColor` only (outline icons, no filled shapes).
- Each icon is a single idea; no text; a point is never drawn as a small circle (the icon test and the no-dots test both check this).
- Icons are `aria-hidden` by default; put the meaning in a visible label or an `aria-label` on the parent control.
- Angled strokes echo the Contour mark.
- Size follows the text: 16 px in dense rows, 18 px in navigation, 20 px in headers.

## Status and severity shapes

State is always a shape, then color, then a word.

| State | Shape | Color |
| --- | --- | --- |
| Success, ready, indexed | `CircleCheck` | success |
| Failed, blocked, critical | `OctagonAlert` | danger |
| Warning, high | `TriangleAlert` | warning |
| Pending, idle, planned | `CircleDashed` (or `Clock` when waiting on something) | muted |
| In progress | spinning arc (`LoaderCircle`) | accent |
| Severity medium / low / info | `CircleAlert` / `CircleArrowDown` / `Info` | warning / muted / muted |

Use `StatusIcon` and `SeverityIcon`; do not draw a status shape inline.
