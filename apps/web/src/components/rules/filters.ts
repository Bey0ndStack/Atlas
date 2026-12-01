export type RuleRow = {
  id: string;
  name: string;
  description: string;
  category: string;
  severity: string;
  blocking: boolean;
  overridable: boolean;
  enabled: boolean;
};
export type RuleMode = "" | "blocking" | "advisory" | "overridable" | "disabled";

export function filterRules<R extends RuleRow>(
  rules: readonly R[],
  f: { q?: string; category?: string; severity?: string; mode?: RuleMode | string },
): R[] {
  const q = f.q?.trim().toLowerCase();
  return rules.filter(
    (r) =>
      (!q || `${r.id} ${r.name} ${r.description}`.toLowerCase().includes(q)) &&
      (!f.category || r.category === f.category) &&
      (!f.severity || r.severity === f.severity) &&
      (!f.mode ||
        (f.mode === "blocking" && r.blocking) ||
        (f.mode === "advisory" && !r.blocking) ||
        (f.mode === "overridable" && r.overridable) ||
        (f.mode === "disabled" && !r.enabled)),
  );
}
