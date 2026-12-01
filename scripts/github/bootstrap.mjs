#!/usr/bin/env node
// Idempotently applies .github/backlog/backlog.mjs to a GitHub repository with the gh CLI.
// Never deletes or overwrites anything: existing labels, milestones and issues (matched by
// name/title) are left untouched.
//
//   node scripts/github/bootstrap.mjs --dry-run
//   node scripts/github/bootstrap.mjs --repo Bey0ndStack/beyondstack-atlas [--create-repo]
import { execFileSync } from "node:child_process";
import { issues, labels, milestones } from "../../.github/backlog/backlog.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const repo = opt("repo", "Bey0ndStack/beyondstack-atlas");
const dry = flag("dry-run");
const DESCRIPTION =
  "AI-powered cloud architecture engineering platform that transforms user requirements into intelligent, visual, validated cloud architectures and Infrastructure as Code.";

const gh = (...a) => execFileSync("gh", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const ghJson = (...a) => JSON.parse(gh(...a) || "null");

function body(issue) {
  return [
    "## Scope",
    issue.scope || "_See milestone and docs/ROADMAP.md._",
    "## Acceptance criteria",
    ...issue.ac.map((c) => `- [${issue.done ? "x" : " "}] ${c}`),
    "## Definition of Done",
    "- Merged via PR with green CI (lint, typecheck, unit, integration)\n- Docs and `docs/IMPLEMENTATION_STATUS.md` updated\n- Acceptance criteria demonstrated",
    "",
    "_Managed by `scripts/github/bootstrap.mjs` — edit `.github/backlog/backlog.mjs`._",
  ].join("\n\n");
}

function summary() {
  const done = issues.filter((i) => i.done).length;
  console.log(`repo: ${repo}`);
  console.log(
    `labels: ${labels.length}, milestones: ${milestones.length}, issues: ${issues.length} (${done} delivered → will be closed)`,
  );
  for (const m of milestones) {
    const its = issues.filter((i) => i.milestone === m.title);
    console.log(`  ${m.title}: ${its.length} issues (${its.filter((i) => i.done).length} done)`);
  }
  const unknown = issues.filter((i) => !milestones.some((m) => m.title === i.milestone));
  if (unknown.length)
    throw new Error(`issues reference unknown milestones: ${unknown.map((i) => i.title).join(", ")}`);
  const known = new Set(labels.map((l) => l[0]));
  for (const i of issues)
    for (const l of i.labels) if (!known.has(l)) throw new Error(`unknown label ${l} on "${i.title}"`);
  const titles = issues.map((i) => i.title);
  if (new Set(titles).size !== titles.length) throw new Error("duplicate issue titles");
}

summary();
if (dry) {
  console.log("\n--dry-run: no changes made. Sample issue body:\n");
  console.log(body(issues[0]));
  process.exit(0);
}

gh("auth", "status");

try {
  gh("api", `repos/${repo}`);
} catch {
  if (!flag("create-repo"))
    throw new Error(`${repo} not found or not accessible. Re-run with --create-repo to create it (private).`);
  console.log(`creating private repository ${repo}`);
  gh("repo", "create", repo, "--private", "--description", DESCRIPTION);
}

const existingLabels = new Set(
  ghJson("label", "list", "--repo", repo, "--limit", "500", "--json", "name").map((l) => l.name),
);
for (const [name, color, description] of labels) {
  if (existingLabels.has(name)) continue;
  gh("label", "create", name, "--repo", repo, "--color", color, "--description", description);
  console.log(`label + ${name}`);
}

const existingMilestones = new Map(
  ghJson("api", `repos/${repo}/milestones?state=all&per_page=100`).map((m) => [m.title, m.number]),
);
for (const m of milestones) {
  if (existingMilestones.has(m.title)) continue;
  const created = ghJson(
    "api",
    `repos/${repo}/milestones`,
    "-f",
    `title=${m.title}`,
    "-f",
    `description=${m.description}`,
  );
  existingMilestones.set(m.title, created.number);
  console.log(`milestone + ${m.title}`);
}

const existingIssues = new Map(
  ghJson(
    "issue",
    "list",
    "--repo",
    repo,
    "--state",
    "all",
    "--limit",
    "2000",
    "--json",
    "title,number,state",
  ).map((i) => [i.title, i]),
);
for (const issue of issues) {
  let current = existingIssues.get(issue.title);
  if (!current) {
    const url = gh(
      "issue",
      "create",
      "--repo",
      repo,
      "--title",
      issue.title,
      "--body",
      body(issue),
      "--milestone",
      issue.milestone,
      ...issue.labels.flatMap((l) => ["--label", l]),
    ).trim();
    current = { number: Number(url.split("/").pop()), state: "OPEN" };
    console.log(`issue + #${current.number} ${issue.title}`);
  }
  if (issue.done && current.state === "OPEN") {
    gh(
      "issue",
      "close",
      String(current.number),
      "--repo",
      repo,
      "--comment",
      "Delivered in the initial foundation commit. See docs/IMPLEMENTATION_STATUS.md.",
    );
    console.log(`issue ✓ #${current.number}`);
  }
}
console.log("done");
