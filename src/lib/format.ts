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
};

export function describeActivity(action: string): string {
  return ACTION_TEXT[action] ?? action;
}
