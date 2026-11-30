const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(date: Date, now = new Date()): string {
  const s = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(s);
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(s / 86400), "day");
  return date.toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" });
}

const ACTION_TEXT: Record<string, string> = {
  "user.registered": "created the workspace",
  "project.created": "created project",
  "project.updated": "updated project",
  "project.archived": "archived project",
  "project.restored": "restored project",
  "requirements.extracted": "updated requirements with the AI analyst",
  "requirements.set": "set a requirement",
  "requirements.approve": "approved a requirement",
  "requirements.reject": "rejected a requirement",
  "requirements.clear": "cleared a requirement",
  "architecture.approve_requirements": "approved the requirements",
  "architecture.generate": "generated architecture alternatives",
  "architecture.rescore": "re-ranked alternatives",
  "architecture.select": "selected an architecture",
  "architecture.reject": "rejected an architecture",
  "architecture.reconsider": "reconsidered an architecture",
  "architecture.edit": "edited the architecture",
  "architecture.approve_values": "approved proposed values",
  "architecture.approve": "approved the architecture",
  "architecture.combine": "combined architecture alternatives",
  "architecture.restore": "restored an earlier architecture version",
  "architecture.import": "imported a draw.io diagram",
};

export function describeActivity(action: string, withProject = false): string {
  const text = ACTION_TEXT[action] ?? action;
  // Requirement actions read "… in <project>" where a project name follows (overview), plain elsewhere.
  return withProject && (action.startsWith("requirements.") || action.startsWith("architecture."))
    ? `${text} in`
    : text;
}
