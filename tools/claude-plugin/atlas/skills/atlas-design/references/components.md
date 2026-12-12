# Atlas UI component catalogue (snapshot)

**Verified on 2026-12-12** against branch `feat/ui-polish-components` (ADR-0023). The files win over this page.
Paths are under `apps/web/src/components`.

| Component                          | File                                      | Use it for                                                                              | Do not                                                                 |
| ---------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `Select`                           | `ui/select.tsx` (+ `lib/select-nav.ts`)   | every dropdown; `options: {value,label,hint?,icon?,disabled?}[]`; pass `name` for forms | use `<select>`; put long labels without `menuMinWidth` (default 200px) |
| `Button`, `ButtonLink`             | `ui/button.tsx` + `.atlas-btn*`           | actions; variants primary/secondary/ghost/danger; sizes sm/md/lg/icon                   | two primary buttons in one view; icon button without `aria-label`      |
| `Tabs`                             | `ui/tabs.tsx`                             | page tabs (`underline`) and switches inside a panel (`segmented`, `panels={false}`)     | tabs without matching `role="tabpanel"` ids                            |
| `Card`                             | `ui/card.tsx`                             | titled side information, settings sections                                              | wrap everything in cards                                               |
| `Table`, `THead`, `TH`, `TR`, `TD` | `ui/table.tsx`                            | records with several columns; hide secondary columns on phones                          | a raw `<table>`; fixed widths above 390px                              |
| `ProjectList`                      | `workspace/project-list.tsx`              | the project list (rows, stage icon tile, fixed columns)                                 | a table of projects                                                    |
| `ActivityFeed`                     | `workspace/activity-feed.tsx`             | project history; `compact` on the overview, grouped by day on the Activity page         | history on the overview page                                           |
| `StatusBadge`, `StatusIcon`        | `ui/badges.tsx`                           | tinted pill with a status shape and a word                                              | a coloured dot                                                         |
| `TierBadge`                        | `ui/badges.tsx`                           | plan chip (Sprout, Zap, Users, Building2)                                               | colour as the only signal                                              |
| Knowledge search bar               | `knowledge/knowledge-base.tsx`            | command-style input: scope select, Search/Ask switch, `/` shortcut, example chips       | reintroduce a native select or a separate Search button row            |
| Chat + requirements                | `requirements/requirements-workspace.tsx` | analyst chat card, section cards with value chips and hover actions                     | rename the accessible labels (E2E uses them)                           |

## Behaviour contracts worth testing

- `Select`: Enter/Space opens or chooses, Escape closes and returns focus to the trigger, typeahead jumps, disabled
  options are skipped, menu flips above near the bottom of the screen, outside click closes.
- `Tabs`: ArrowLeft/Right/Home/End move and select; the active tab has `tabIndex=0`, others `-1`.
- Requirement rows keep fixed columns (label 9rem, chip 8.75rem, actions 4.75rem) so chips line up; actions show on
  hover/focus and always on touch.
