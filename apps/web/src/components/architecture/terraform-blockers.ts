import type { TerraformBlocker } from "./terraform-api";

/** One readable line per blocker item. Unknown shapes fall back to their values, so nothing is silently dropped. */
export function blockerLines(b: TerraformBlocker): string[] {
  const lines: string[] = [];
  for (const f of b.findings ?? []) lines.push(`${f.ruleId}: ${f.message}`);
  for (const item of b.items ?? []) {
    switch (b.code) {
      case "unsupported_kinds":
        lines.push(`${item.resourceId} (${item.kind})`);
        break;
      case "unsupported_relationships":
        lines.push(`${item.relationshipId} (${item.type})`);
        break;
      case "unresolved_properties":
        lines.push(`${item.resourceId}.${item.property} is ${item.state}`);
        break;
      case "template_refusals":
        lines.push(`${item.resourceId}: ${item.reason}`);
        break;
      case "duplicate_relationship_ids":
        lines.push(`${item.relationshipId}`);
        break;
      default:
        lines.push(Object.values(item).join(" · "));
    }
  }
  return lines;
}

export const BLOCKER_TITLE: Record<string, string> = {
  not_approved: "Architecture is not approved",
  invalid_architecture: "Architecture document is invalid",
  blocking_findings: "Blocking findings",
  unsupported_kinds: "No Terraform template yet",
  unsupported_relationships: "Relationships without a Terraform mapping",
  unresolved_properties: "Values not decided",
  template_refusals: "Template cannot express this faithfully",
  duplicate_relationship_ids: "Duplicate relationship ids",
};

export const blockerTitle = (code: string) => BLOCKER_TITLE[code] ?? code.replaceAll("_", " ");
