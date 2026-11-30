#!/usr/bin/env node
// Renders docs/ROADMAP.md from .github/backlog/backlog.mjs (usage: npm run roadmap).
import { issues, milestones } from "../../.github/backlog/backlog.mjs";

let out = `# Roadmap\n\nMilestones and issues are generated from [\`.github/backlog/backlog.mjs\`](../.github/backlog/backlog.mjs) and applied to GitHub with \`scripts/github/bootstrap.mjs\`. This file is regenerated from the same data (\`npm run roadmap\`), so the two never drift.\n\nEvery milestone shares one Definition of Done: merged via PR with green CI (lint, typecheck, unit, integration); docs and IMPLEMENTATION_STATUS updated; acceptance criteria demonstrated.\n\nLegend: ✅ delivered · ⬜ open\n`;
for (const m of milestones) {
  const its = issues.filter((i) => i.milestone === m.title);
  out += `\n## ${m.title}\n\n- **Objective:** ${m.objective}\n- **Deliverable:** ${m.deliverable}\n- **Dependencies:** ${m.dependencies}\n- **Acceptance:** ${m.acceptance}\n\n| | Issue | Labels |\n| --- | --- | --- |\n`;
  for (const i of its)
    out += `| ${i.done ? "✅" : "⬜"} | ${i.title} | ${i.labels.map((l) => "`" + l + "`").join(" ")} |\n`;
}
process.stdout.write(out);
